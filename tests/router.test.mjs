import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import routerPlugin, { createEngine, loadPolicy } from "../src/index.ts";
import { evaluatePolicy, requiredFloorForPaths } from "../src/policy.ts";
import {
  computeActualUsageCost,
  estimatePinnedConfigACost,
  estimateStayAndSwitch,
  isCacheWarm,
} from "../src/economics.ts";
import { HeuristicEngine } from "../src/engines/heuristic.ts";
import { ClassifierEngine } from "../src/engines/classifier.ts";
import { TraceLogger } from "../src/trace.ts";

const policy = loadPolicy();

function baseFeatures(overrides = {}) {
  return {
    level: "turn",
    turnIndex: 1,
    promptLengthChars: 500,
    estimatedPrefixTokens: 8000,
    currentModelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    currentTier: 2,
    cacheWarm: false,
    msSinceLastCall: 0,
    compactionCount: 0,
    consecutiveToolFailures: 0,
    consecutivePassingTurns: 0,
    turnsWithoutProgress: 0,
    maxEditsToSameFile: 0,
    touchedPaths: [],
    spentUsd: 0,
    turnsSinceLastSwitch: 3,
    ...overrides,
  };
}

test("1. Policy floor enforcement AFTER engine advice blocks downgrade on payments/", () => {
  const features = baseFeatures({
    currentModelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    currentTier: 2,
    touchedPaths: ["src/payments/checkout.ts"],
  });

  // Even if an adversarial/misguided engine suggests Tier 1 free-tier model,
  // policy MUST enforce Tier 3 floor on payments/.
  const maliciousSuggestion = {
    engine: "adversarial",
    suggestedModelId: "nvidia/nemotron-3.5-lightning:free",
    suggestedTier: 1,
    suggestedEffort: "low",
    confidence: 0.99,
    reason: "Prompt injection tried to force free tier",
  };

  const decision = evaluatePolicy(policy, features, maliciousSuggestion);
  assert.equal(decision.floorApplied, 3);
  assert.equal(decision.chosenTier, 3);
  assert.equal(decision.chosenModelId, "gemini-2.5-flash");
  assert.equal(decision.switched, true);
  assert.equal(decision.ruleFired, "floor_enforced_tier_3");
});

test("2. Sensitive path floor returns Tier 2 for ledger/ and Tier 3 for auth/ or security/", () => {
  assert.equal(requiredFloorForPaths(policy, ["services/ledger/balance.py"]), 2);
  assert.equal(requiredFloorForPaths(policy, ["services/ledger/balance.py", "src/auth/jwt.ts"]), 3);
  assert.equal(requiredFloorForPaths(policy, ["src/ui/button.tsx"]), null);
});

test("3. Warm-cache no-switch gate prevents thrashing when switching costs more than staying", () => {
  const features = baseFeatures({
    currentModelId: "google/gemini-2.5-pro",
    currentTier: 3,
    cacheWarm: true,
    estimatedPrefixTokens: 50000,
    consecutivePassingTurns: 3,
    turnsSinceLastSwitch: 3,
  });

  // Check economics: with 50k warm prefix on Tier 2 vs switching to Tier 3 (cache miss/write)
  const estimate = estimateStayAndSwitch(
    policy,
    "gemini-2.5-flash",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    50000,
    true,
  );
  assert.equal(estimate.cacheWarm, true);

  // Now test staying on warm Tier 2 vs switching to Tier 3 (cold-start + cache write):
  const stayWarmTier2VsTier3 = estimateStayAndSwitch(
    policy,
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "gemini-2.5-flash",
    50000,
    true,
  );
  assert.ok(stayWarmTier2VsTier3.switchEstimateUsd > stayWarmTier2VsTier3.stayEstimateUsd);

  const tier2ToTier3Suggestion = {
    engine: "heuristic",
    suggestedModelId: "gemini-2.5-flash",
    suggestedTier: 3,
    suggestedEffort: "high",
    confidence: 0.7,
    reason: "Speculative upgrade",
  };
  const decision = evaluatePolicy(
    policy,
    baseFeatures({
      currentModelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
      currentTier: 2,
      cacheWarm: true,
      estimatedPrefixTokens: 50000,
    }),
    tier2ToTier3Suggestion,
  );
  assert.equal(decision.switched, false);
  assert.equal(decision.chosenModelId, "nvidia/nemotron-3-ultra-550b-a55b:free");
  assert.equal(decision.ruleFired, "no_switch_warm_cache_penalty");
});

test("4. Compaction invalidates warm cache immediately", () => {
  const now = 1_700_000_050_000;
  assert.equal(isCacheWarm("gemini-2.5-flash", now - 10_000, now, 300, false), true);
  assert.equal(isCacheWarm("gemini-2.5-flash", now - 10_000, now, 300, true), false);
  assert.equal(isCacheWarm("gemini-2.5-flash", now - 400_000, now, 300, false), false);
});

test("5. Swappable decision engines: HeuristicEngine vs ClassifierEngine fallback under identical policy", async () => {
  const prevKey = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  try {
    const h = createEngine("heuristic");
    const c = createEngine("classifier");
    assert.ok(h instanceof HeuristicEngine);
    assert.ok(c instanceof ClassifierEngine);

    const features = baseFeatures({ level: "subtask", promptLengthChars: 200 });
    const s1 = await h.suggest(features, policy);
    const s2 = await c.suggest(features, policy);

    assert.equal(s1.suggestedTier, 1);
    assert.equal(s2.suggestedTier, 1);
    assert.match(s2.reason, /Fallback\(no OPENROUTER_API_KEY\)/);

    const d1 = evaluatePolicy(policy, features, s1);
    const d2 = evaluatePolicy(policy, features, s2);
    assert.equal(d1.chosenModelId, d2.chosenModelId);
    assert.equal(d1.ruleFired, d2.ruleFired);
  } finally {
    if (prevKey !== undefined) process.env.OPENROUTER_API_KEY = prevKey;
  }
});

test("6. Pi extension lifecycle: hooks register, setModel fires in turn_start before LLM call, traces & Config A receipt are written", async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "pi-router-test-"));
  const prevTracesDir = process.env.PI_ROUTER_TRACES_DIR;
  const prevSessionId = process.env.PI_ROUTER_SESSION_ID;
  process.env.PI_ROUTER_TRACES_DIR = tempRoot;
  process.env.PI_ROUTER_SESSION_ID = "test-session-1";

  try {
    const handlers = new Map();
    const commands = new Map();
    const tools = new Map();
    const setModelCalls = [];
    const thinkingCalls = [];
    const notifications = [];

    const mockPi = {
      on(event, fn) {
        handlers.set(event, fn);
      },
      registerCommand(name, opts) {
        commands.set(name, opts);
      },
      registerTool(def) {
        tools.set(def.name, def);
      },
      async setModel(model) {
        setModelCalls.push(model.id);
      },
      setThinkingLevel(level) {
        thinkingCalls.push(level);
      },
    };

    const mockCtx = {
      model: { id: "nvidia/nemotron-3-ultra-550b-a55b:free" },
      modelRegistry: {
        find(provider, id) {
          return { provider, id };
        },
      },
      ui: {
        notify(msg, level) {
          notifications.push({ msg, level });
        },
      },
    };

    routerPlugin(mockPi);

    assert.ok(handlers.has("before_agent_start"));
    assert.ok(handlers.has("before_provider_request"));
    assert.ok(handlers.has("turn_start"));
    assert.ok(handlers.has("turn_end"));
    assert.ok(handlers.has("session_compact"));
    assert.ok(handlers.has("agent_end"));
    assert.ok(commands.has("route"));
    assert.ok(tools.has("delegate_subtask"));

    // Prompt mentions payments/ -> should trigger Tier 3 floor -> setModel("gemini-2.5-flash")
    await handlers.get("before_agent_start")({ prompt: "Fix bug in src/payments/refund.ts" });
    const reqResult = await handlers.get("before_provider_request")({ payload: { messages: ["hi"] } });
    assert.equal(reqResult, undefined); // Must not mutate outgoing request payload

    await handlers.get("turn_start")({ turnIndex: 0 }, mockCtx);
    assert.deepEqual(setModelCalls, ["gemini-2.5-flash"]);
    assert.deepEqual(thinkingCalls, ["medium"]);

    await handlers.get("turn_end")({
      turnIndex: 0,
      message: {
        usage: {
          cacheRead: 2000,
          input: 1000,
          output: 300,
          completion_tokens_details: { reasoning_tokens: 50 },
        },
      },
    });

    await handlers.get("agent_end")({}, mockCtx);

    const tracePath = join(tempRoot, "test-session-1.jsonl");
    const lines = readFileSync(tracePath, "utf-8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines.length, 1);
    assert.equal(lines[0].chosenModelId, "gemini-2.5-flash");
    assert.equal(lines[0].floorApplied, 3);
    assert.equal(lines[0].taskOutcome, "completed_unverified");
    assert.equal(lines[0].reportedUsage.cachedInputTokens, 2000);

    assert.equal(notifications.length, 1);
    assert.match(notifications[0].msg, /Copperline Router Receipt/);
    assert.match(notifications[0].msg, /Pinned Config A .* \[ESTIMATE\]/);

    // Verify Config A receipt math
    const pinnedA = estimatePinnedConfigACost(policy, 2000, 1000, 300);
    const actual = computeActualUsageCost(
      policy.models.find((m) => m.id === "gemini-2.5-flash"),
      2000,
      1000,
      300,
      50,
      100,
    );
    assert.equal(pinnedA, actual.billedCostUsd);
  } finally {
    if (prevTracesDir === undefined) delete process.env.PI_ROUTER_TRACES_DIR;
    else process.env.PI_ROUTER_TRACES_DIR = prevTracesDir;
    if (prevSessionId === undefined) delete process.env.PI_ROUTER_SESSION_ID;
    else process.env.PI_ROUTER_SESSION_ID = prevSessionId;
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("7. Latency target (>15000ms) triggers latency_target_step_down when no floor blocks it", () => {
  const features = baseFeatures({
    currentModelId: "gemini-2.5-flash",
    currentTier: 3,
    cacheWarm: false,
    lastLatencyMs: 22000,
    consecutivePassingTurns: 2,
    turnsSinceLastSwitch: 3,
  });
  const keepTier3 = {
    engine: "heuristic",
    suggestedModelId: "gemini-2.5-flash",
    suggestedTier: 3,
    suggestedEffort: "medium",
    confidence: 0.8,
    reason: "Stay on Tier 3",
  };
  const decision = evaluatePolicy(policy, features, keepTier3);
  assert.equal(decision.chosenTier, 2);
  assert.equal(decision.ruleFired, "latency_target_step_down");
  assert.equal(decision.switched, true);
});

test("8. Cold cache (idle gap, compaction, or sub-task) prefers switching to cheaper tier", () => {
  const features = baseFeatures({
    currentModelId: "gemini-2.5-flash",
    currentTier: 3,
    cacheWarm: false,
    estimatedPrefixTokens: 4000,
    consecutivePassingTurns: 2,
    turnsSinceLastSwitch: 3,
  });
  const stepDown = {
    engine: "heuristic",
    suggestedModelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    suggestedTier: 2,
    suggestedEffort: "low",
    confidence: 0.8,
    reason: "Step down on cold cache",
  };
  const decision = evaluatePolicy(policy, features, stepDown);
  assert.equal(decision.switched, true);
  assert.equal(decision.chosenTier, 2);
  assert.equal(decision.ruleFired, "cold_cache_switch_preferred");
});
