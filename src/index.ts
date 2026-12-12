import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  computeActualUsageCost,
  estimatePinnedConfigACost,
  findModel,
  isCacheWarm,
} from "./economics.ts";
import { ClassifierEngine } from "./engines/classifier.ts";
import { HeuristicEngine } from "./engines/heuristic.ts";
import { evaluatePolicy } from "./policy.ts";
import { TraceLogger } from "./trace.ts";
import type { DecisionEngine, PolicyConfig, SessionFeatures, TraceRecord } from "./types.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

export function loadPolicy(policyPath = join(ROOT, "policy.json")): PolicyConfig {
  return JSON.parse(readFileSync(policyPath, "utf-8")) as PolicyConfig;
}

export function createEngine(name?: string): DecisionEngine {
  const mode = (name || process.env.PI_ROUTER_ENGINE || "heuristic").toLowerCase();
  return mode === "classifier" ? new ClassifierEngine() : new HeuristicEngine();
}

function extractPathsFromText(text: string): string[] {
  const matches = text.match(/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_./-]*/g);
  return matches ? Array.from(new Set(matches)) : [];
}

function formatReceipt(policy: PolicyConfig, records: TraceRecord[]): string {
  const counts: Record<string, number> = {};
  let totalCached = 0;
  let totalUncached = 0;
  let totalOutput = 0;
  let totalBilled = 0;
  let totalList = 0;
  let switches = 0;

  for (const r of records) {
    counts[r.chosenModelId] = (counts[r.chosenModelId] ?? 0) + 1;
    if (r.switched) switches += 1;
    if (r.reportedUsage) {
      totalCached += r.reportedUsage.cachedInputTokens;
      totalUncached += r.reportedUsage.uncachedInputTokens;
      totalOutput += r.reportedUsage.outputTokens;
      totalBilled += r.reportedUsage.billedCostUsd;
      totalList += r.reportedUsage.listEquivalentCostUsd;
    }
  }

  const totalInput = totalCached + totalUncached;
  const cacheHitPct = totalInput > 0 ? ((totalCached / totalInput) * 100).toFixed(1) : "0.0";
  const configAEst = estimatePinnedConfigACost(policy, totalCached, totalUncached, totalOutput);
  const mix = Object.entries(counts)
    .map(([m, c]) => `${m} (${c})`)
    .join(", ");

  return [
    "--- Copperline Router Receipt ---",
    `Policy: ${policy.name} v${policy.version}`,
    `Model mix: ${mix || "none"} | Switches: ${switches}`,
    `Tokens: cached_in=${totalCached}, uncached_in=${totalUncached}, out=${totalOutput} | Cache hit rate: ${cacheHitPct}%`,
    `Cost: billed=$${totalBilled.toFixed(4)} (list-equiv=$${totalList.toFixed(4)})`,
    `Pinned Config A (${policy.pinnedBaselineModel}) [ESTIMATE]: $${configAEst.toFixed(4)}`,
    "---------------------------------",
  ].join("\n");
}

export default function copperlineRouterExtension(pi: any) {
  const policy = loadPolicy();
  let engine: DecisionEngine = createEngine();
  let enabled = process.env.PI_ROUTER_DISABLED !== "1";

  const sessionId = process.env.PI_ROUTER_SESSION_ID || `pi-${Date.now()}`;
  const tracesDir = process.env.PI_ROUTER_TRACES_DIR || join(ROOT, "traces");
  const logger = new TraceLogger(tracesDir, sessionId);

  let currentModelId = policy.pinnedBaselineModel;
  let lastModelId: string | null = null;
  let lastCallAtMs: number | null = null;
  let lastLatencyMs = 0;
  let lastStopReason: string | null = null;
  let callStartedAtMs = Date.now();
  let compactedSinceLastCall = false;
  let compactionCount = 0;
  let estimatedPrefixTokens = 1500;
  let promptLengthChars = 0;
  let consecutiveToolFailures = 0;
  let consecutivePassingTurns = 0;
  let turnsWithoutProgress = 0;
  let turnsSinceLastSwitch = 99;
  let spentUsd = 0;
  const touchedPaths = new Set<string>();
  const fileEditCounts = new Map<string, number>();

  async function applyModelIfAvailable(ctx: any, modelId: string, effort: string) {
    const spec = findModel(policy, modelId);
    const model =
      ctx?.modelRegistry?.find?.(spec.provider, modelId) ??
      ctx?.modelRegistry?.find?.("google", modelId) ??
      ctx?.modelRegistry?.find?.("openrouter", modelId);
    if (model && typeof pi.setModel === "function") {
      await pi.setModel(model);
    }
    if (typeof pi.setThinkingLevel === "function") {
      pi.setThinkingLevel(effort);
    }
  }

  pi.on("before_agent_start", async (event: any) => {
    const prompt = typeof event?.prompt === "string" ? event.prompt : "";
    promptLengthChars = prompt.length;
    for (const p of extractPathsFromText(prompt)) {
      touchedPaths.add(p);
    }
  });

  pi.on("before_provider_request", async (event: any) => {
    try {
      const bytes = JSON.stringify(event?.payload ?? {}).length;
      estimatedPrefixTokens = Math.max(200, Math.round(bytes / 4));
    } catch {
      // Keep previous estimate
    }
    // Never mutate the outgoing request outside sub-tasks so we never break prefix caching.
    return undefined;
  });

  pi.on("session_compact", async () => {
    compactedSinceLastCall = true;
    compactionCount += 1;
  });

  pi.on("tool_result", async (event: any) => {
    const isErr = Boolean(event?.isError);
    if (isErr) {
      consecutiveToolFailures += 1;
      consecutivePassingTurns = 0;
      turnsWithoutProgress += 1;
    } else {
      consecutiveToolFailures = 0;
      consecutivePassingTurns += 1;
      turnsWithoutProgress = 0;
    }
    const pathArg = event?.input?.path ?? event?.input?.file_path ?? event?.input?.TargetFile;
    if (typeof pathArg === "string") {
      touchedPaths.add(pathArg);
      if (["edit", "write", "edit_file", "write_file"].includes(String(event?.toolName ?? ""))) {
        fileEditCounts.set(pathArg, (fileEditCounts.get(pathArg) ?? 0) + 1);
      }
    }
  });

  pi.on("turn_start", async (event: any, ctx: any) => {
    callStartedAtMs = Date.now();
    if (!enabled) {
      await applyModelIfAvailable(ctx, policy.pinnedBaselineModel, "medium");
      return;
    }

    const activeSpec = findModel(policy, ctx?.model?.id ?? currentModelId);
    const nowMs = Date.now();
    const warm = isCacheWarm(
      lastModelId,
      lastCallAtMs,
      nowMs,
      activeSpec.cacheTtlSeconds,
      compactedSinceLastCall,
    );

    const maxEdits = fileEditCounts.size > 0 ? Math.max(...fileEditCounts.values()) : 0;
    const features: SessionFeatures = {
      level: "turn",
      turnIndex: Number(event?.turnIndex ?? 0),
      promptLengthChars,
      estimatedPrefixTokens,
      currentModelId: activeSpec.id,
      currentTier: activeSpec.tier,
      cacheWarm: warm,
      msSinceLastCall: lastCallAtMs ? nowMs - lastCallAtMs : 0,
      lastLatencyMs,
      compactionCount,
      consecutiveToolFailures,
      consecutivePassingTurns,
      turnsWithoutProgress,
      maxEditsToSameFile: maxEdits,
      touchedPaths: Array.from(touchedPaths),
      spentUsd,
      turnsSinceLastSwitch,
    };

    const suggestion = await engine.suggest(features, policy);
    const decision = evaluatePolicy(policy, features, suggestion);

    if (decision.switched) {
      await applyModelIfAvailable(ctx, decision.chosenModelId, decision.chosenEffort);
      lastModelId = decision.chosenModelId;
      lastCallAtMs = null;
      turnsSinceLastSwitch = 0;
    } else {
      turnsSinceLastSwitch += 1;
    }

    currentModelId = decision.chosenModelId;
    compactedSinceLastCall = false;

    logger.append({
      timestamp: new Date().toISOString(),
      sessionId,
      policyVersion: policy.version,
      level: "turn",
      turnIndex: features.turnIndex,
      engineInput: features,
      engineOutput: suggestion,
      policyRule: decision.ruleFired,
      floorApplied: decision.floorApplied,
      chosenModelId: decision.chosenModelId,
      chosenEffort: decision.chosenEffort,
      switched: decision.switched,
      stayEstimateUsd: decision.estimate.stayEstimateUsd,
      switchEstimateUsd: decision.estimate.switchEstimateUsd,
      taskOutcome: "running",
    });
  });

  pi.on("turn_end", async (event: any) => {
    const nowMs = Date.now();
    lastCallAtMs = nowMs;
    lastModelId = currentModelId;
    const latencyMs = nowMs - callStartedAtMs;
    lastLatencyMs = latencyMs;
    lastStopReason = typeof event?.message?.stopReason === "string" ? event.message.stopReason : null;

    const u = event?.message?.usage ?? {};
    const cached = Number(u.cacheRead ?? u.prompt_tokens_details?.cached_tokens ?? 0);
    const uncached = Number(u.input ?? u.prompt_tokens ?? 0);
    const output = Number(u.output ?? u.completion_tokens ?? 0);
    const reasoning = Number(u.completion_tokens_details?.reasoning_tokens ?? 0);
    const providerCost = typeof u.cost?.total === "number" ? u.cost.total : typeof u.cost === "number" ? u.cost : undefined;

    const modelSpec = findModel(policy, currentModelId);
    const reported = computeActualUsageCost(modelSpec, cached, uncached, output, reasoning, latencyMs, providerCost);
    spentUsd += reported.billedCostUsd;
    logger.updateLastUsage(reported);
  });

  pi.on("agent_end", async (_event: any, ctx: any) => {
    const envOutcome = process.env.PI_ROUTER_TASK_OUTCOME;
    const outcome =
      envOutcome === "passed" || envOutcome === "failed" || envOutcome === "aborted"
        ? envOutcome
        : lastStopReason === "error"
          ? "failed"
          : lastStopReason === "aborted"
            ? "aborted"
            : "completed_unverified";
    logger.finalizeOutcome(outcome);
    const receipt = formatReceipt(policy, logger.all());
    ctx?.ui?.notify?.(receipt, "info");
    if (!ctx?.ui?.notify) {
      console.error(receipt);
    }
  });

  pi.registerCommand("route", {
    description: "Inspect or control Copperline model routing (/route [off|on|engine heuristic|classifier])",
    handler: async (args: string, ctx: any) => {
      const parts = (args ?? "").trim().split(/\s+/).filter(Boolean);
      if (parts[0] === "off") {
        enabled = false;
        await applyModelIfAvailable(ctx, policy.pinnedBaselineModel, "medium");
        ctx?.ui?.notify?.(`Routing OFF. Pinned to ${policy.pinnedBaselineModel}.`, "info");
        return;
      }
      if (parts[0] === "on") {
        enabled = true;
        ctx?.ui?.notify?.(`Routing ON (engine=${engine.name}, policy=v${policy.version}).`, "info");
        return;
      }
      if (parts[0] === "engine" && (parts[1] === "heuristic" || parts[1] === "classifier")) {
        engine = createEngine(parts[1]);
        ctx?.ui?.notify?.(`Switched decision engine to ${engine.name} (policy unchanged).`, "info");
        return;
      }
      const recent = logger.recent(5);
      const summary = recent
        .map(
          (r) =>
            `[turn ${r.turnIndex} ${r.level}] ${r.chosenModelId} (effort=${r.chosenEffort}) rule=${r.policyRule} stay=$${r.stayEstimateUsd.toFixed(4)} switch=$${r.switchEstimateUsd.toFixed(4)}`,
        )
        .join("\n");
      ctx?.ui?.notify?.(
        `Routing ${enabled ? "ON" : "OFF"} | engine=${engine.name} | policy=v${policy.version}\n${summary || "No decisions yet."}`,
        "info",
      );
    },
  });

  pi.registerTool({
    name: "delegate_subtask",
    label: "Delegate Sub-Task",
    description: "Run a focused sub-task in a fresh context with a written spec and independent model routing.",
    parameters: {
      type: "object",
      properties: {
        goal: { type: "string", description: "Clear goal for the fresh-context sub-task." },
        paths: { type: "array", items: { type: "string" }, description: "Relevant file paths the sub-task touches." },
        contextSummary: { type: "string", description: "Minimal facts the child needs so it does not rediscover parent state." },
        constraints: { type: "string", description: "Constraints or verification rule." },
      },
      required: ["goal", "paths", "contextSummary"],
    } as any,
    execute: async (_id: string, params: { goal: string; paths: string[]; contextSummary: string; constraints?: string }) => {
      const specText = `Goal: ${params.goal}\nPaths: ${params.paths.join(", ")}\nContext: ${params.contextSummary}\nConstraints: ${params.constraints ?? "None"}`;
      const features: SessionFeatures = {
        level: "subtask",
        turnIndex: 0,
        promptLengthChars: specText.length,
        estimatedPrefixTokens: Math.max(100, Math.round(specText.length / 4)),
        currentModelId: policy.cheapestBaselineModel,
        currentTier: 1,
        cacheWarm: false, // Fresh context always starts cold
        msSinceLastCall: 0,
        compactionCount,
        consecutiveToolFailures: 0,
        consecutivePassingTurns: 0,
        turnsWithoutProgress: 0,
        maxEditsToSameFile: 0,
        touchedPaths: params.paths,
        spentUsd,
        turnsSinceLastSwitch: 99,
      };
      const suggestion = await engine.suggest(features, policy);
      const decision = evaluatePolicy(policy, features, suggestion);

      const apiKey = process.env.OPENROUTER_API_KEY;
      let outputText = `[dry-run subtask] Routed to ${decision.chosenModelId} (${decision.ruleFired})`;
      let reported = computeActualUsageCost(findModel(policy, decision.chosenModelId), 0, features.estimatedPrefixTokens, 0, 0, 0);

      if (apiKey) {
        const t0 = Date.now();
        const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: decision.chosenModelId,
            max_tokens: 800,
            messages: [
              { role: "system", content: "You are a focused sub-task worker. Answer concisely from the given spec." },
              { role: "user", content: specText },
            ],
          }),
        });
        const data = (await resp.json()) as any;
        outputText = data?.choices?.[0]?.message?.content ?? JSON.stringify(data);
        const u = data?.usage ?? {};
        reported = computeActualUsageCost(
          findModel(policy, decision.chosenModelId),
          Number(u.prompt_tokens_details?.cached_tokens ?? 0),
          Number(u.prompt_tokens ?? features.estimatedPrefixTokens),
          Number(u.completion_tokens ?? 0),
          Number(u.completion_tokens_details?.reasoning_tokens ?? 0),
          Date.now() - t0,
          typeof u.cost === "number" ? u.cost : undefined,
        );
      }

      logger.append({
        timestamp: new Date().toISOString(),
        sessionId,
        policyVersion: policy.version,
        level: "subtask",
        turnIndex: 0,
        engineInput: features,
        engineOutput: suggestion,
        policyRule: decision.ruleFired,
        floorApplied: decision.floorApplied,
        chosenModelId: decision.chosenModelId,
        chosenEffort: decision.chosenEffort,
        switched: decision.switched,
        stayEstimateUsd: decision.estimate.stayEstimateUsd,
        switchEstimateUsd: decision.estimate.switchEstimateUsd,
        reportedUsage: reported,
        taskOutcome: "running",
      });

      return {
        content: [{ type: "text", text: `[subtask model=${decision.chosenModelId} rule=${decision.ruleFired}]\n${outputText}` }],
        details: { model: decision.chosenModelId, rule: decision.ruleFired, usage: reported },
      };
    },
  });
}
