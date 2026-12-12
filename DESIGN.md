# Design: Copperline Pi Model Router

## 1. Two-Level Routing & Next-Call Verification

Inspection of `@earendil-works/pi-coding-agent` (`dist/core/agent-session.js` and `dist/core/agent-loop.js`) shows that `pi.setModel(model)` mutates `this.agent.state.model`, and `AgentSession._installAgentRequestProjection()` re-reads `this.agent.state.model` inside `prepareRequest()` right before `streamAssistantResponse()`. Because `turn_start` fires before `prepareRequest()`, calling `pi.setModel()` and `pi.setThinkingLevel()` inside `turn_start` takes effect on the **very next LLM call**.

- **Next-call test & result:** `tests/router.test.mjs` (Test 6) mocks `AgentSession` (`pi.setModel`, `pi.setThinkingLevel`) and verifies that after `before_agent_start` sees `src/payments/refund.ts`, `turn_start` immediately calls `pi.setModel("gemini-2.5-flash")` and `pi.setThinkingLevel("medium")` *before* the LLM call executes. `traces/google-smoke.jsonl` and `traces/heldout-best/*.jsonl` confirm this in live runs.
- **Outside sub-tasks (`before_provider_request`):** `src/index.ts` reads payload length (`Math.round(bytes / 4)`) to estimate `estimatedPrefixTokens` and returns `undefined`—never mutating `messages`, `systemPrompt`, or `tools`.
- **Sub-task level (`delegate_subtask`):** Receives only a written spec (`goal`, `paths`, `contextSummary`, `constraints`). Why: because the sub-task starts with `cacheWarm: false` and no parent history, it needs `goal`/`constraints` to bound execution, `paths` so `requiredFloorForPaths()` enforces sensitive floors, and `contextSummary` so it does not waste turns rediscovering parent state.

## 2. Context Integrity: Model Switch & Compaction

- **Model switch (`if (decision.switched)` in `src/index.ts`):** `lastModelId` updates to `decision.chosenModelId`, `lastCallAtMs` resets to `null`, and `turnsSinceLastSwitch` resets to `0`. Conversation messages stay in Pi's `AgentSession`, while **provider-side prompt prefix cache is lost** on the new model (plus any model-specific thinking-block/tool-format differences), so the next call pays `cacheWriteMultiplier: 1.25`.
- **Compaction (`session_compact`):** Sets `compactedSinceLastCall = true` and increments `compactionCount`. `isCacheWarm()` (`src/economics.ts`) immediately returns `false` on the next `turn_start`, resetting the warm-cache gate.

## 3. Switch Economics: Break-Even, Drift & Cold-Cache Preference

In `src/economics.ts`, `estimateStayAndSwitch()` prices staying warm at `cachedReadMultiplier: 0.25` vs. switching at `cacheWriteMultiplier: 1.25`, with `EXPECTED_OUTPUT_TOKENS = 600`. When `cacheWarm` is `false` (after an idle gap `>= 300s`, compaction, or sub-task start), `evaluatePolicy()` (`src/policy.ts`) prefers switching to a cheaper tier (`cold_cache_switch_preferred`).

- **Numerical break-even point (`gemini-2.5-flash` -> `nvidia/nemotron-3-ultra-550b-a55b:free`):**
  - Stay warm: $(P / 10^6)(0.30 \times 0.25) + (600 / 10^6)(2.50) = 0.075(P / 10^6) + 0.001500$
  - Switch cold: $(P / 10^6)(0.15 \times 1.25) + (600 / 10^6)(0.60) = 0.1875(P / 10^6) + 0.000360$
  - Break-even: $0.1125(P^* / 10^6) = 0.001140 \implies \mathbf{P^* = 10,133\text{ prefix tokens}}$. Below `10,133` tokens, switching is cheaper; above `10,133` tokens, staying warm is cheaper.
- **Written comparison with reported usage (`traces/heldout-best/copier-org__copier-2646__tL7tyNa.jsonl`):**
  - **Turn 1 (`gemini-2.5-flash` stay):** `stayEstimateUsd = $0.001633` vs. `reportedUsage.billedCostUsd = $0.0006422` (`1,749` uncached in, `47` out). **Drift (`-$0.000991`):** `EXPECTED_OUTPUT_TOKENS` assumes `600` output tokens (`$0.001500`), whereas actual output was `47` tokens (`$0.0001175`), and `cacheRead` was `0`.
  - **Turn 2 (`switch` at `estimatedPrefixTokens = 1,980 < 10,133`):** `stayEstimateUsd = $0.001648` vs. `switchEstimateUsd = $0.000731`. Because `$0.000731 < $0.001648`, `evaluatePolicy()` allowed `switched: true` to `nvidia/nemotron-3-ultra-550b-a55b:free`. Reported `billedCostUsd` was `$0` (`billedZeroOnFreeTier: true`).
