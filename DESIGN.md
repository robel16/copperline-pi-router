# Design: Copperline Pi Model Router

## 1. Where Routing Hooks Into Pi (`1.8.0`)

Inspection of `@earendil-works/pi-coding-agent` (`dist/core/agent-session.js` and `dist/core/agent-loop.js`) shows that `pi.setModel(model)` mutates `this.agent.state.model`, and `AgentSession._installAgentRequestProjection()` re-reads `this.agent.state.model` inside `prepareRequest()` right before `streamAssistantResponse()`. Because `turn_start` fires before `prepareRequest()`, calling `pi.setModel()` and `pi.setThinkingLevel()` inside `turn_start` takes effect on the **very next LLM call** without restarting the session or mutating the prompt prefix.

`before_provider_request` is strictly read-only: it estimates `estimatedPrefixTokens` from `Math.round(JSON.stringify(payload).length / 4)` and returns `undefined` so prefix caching is never broken by request rewriting.

## 2. Policy vs. Decision Engine Separation

- **Advisory Decision Engines (`src/engines/`):** `HeuristicEngine` and `ClassifierEngine` implement `DecisionEngine.suggest(features, policy)` and are swappable via `PI_ROUTER_ENGINE` or `/route engine heuristic|classifier` with zero policy changes.
- **Enforced Policy (`evaluatePolicy()` in `src/policy.ts`):** Runs **after** the engine suggestion and strictly enforces:
  1. **Step-up on run signals:** `consecutiveToolFailures >= 2`, `repeatedFileEdits >= 3`, or `turnsWithoutProgress >= 2` escalates tier (`step_up_on_run_signals`).
  2. **Sensitive-path floors:** `requiredFloorForPaths()` overrides any lower engine suggestion to Tier 3 for `payments/`, `auth/`, `security/` (`floor_enforced_tier_3`) and Tier 2 for `ledger/` (`floor_enforced_tier_2`).
  3. **Cost ceiling:** Caps non-floor turns at Tier 1 once remaining budget (`$1.50 - spentUsd`) drops to `<= $0.10` (`cost_ceiling_cap`).
  4. **Step-down discipline & latency target:** Requires `consecutivePassingTurns >= 2` before stepping down (`no_switch_step_down_requires_passing_turns`), and steps down 1 tier if `lastLatencyMs > 15000` (`latency_target_step_down`, respecting floors).
  5. **Cooldown & warm-cache gate:** Blocks switches within `switchCooldownTurns: 2` (`no_switch_cooldown_active`) or when `cacheWarm` is true and `switchEstimateUsd >= stayEstimateUsd` (`no_switch_warm_cache_penalty`).

## 3. Switch Economics: Consistent Example

In `src/economics.ts`, `estimateStayAndSwitch()` prices staying on a warm prefix at `cachedReadMultiplier: 0.25` vs. switching at `cacheWriteMultiplier: 1.25`:
- **Small warm prefix (`copier-org__copier-2646`, Turn 2):** `cacheWarm = true`, `estimatedPrefixTokens = 2,003`. Staying on `gemini-2.5-flash` (`$0.30/M` in, `$2.50/M` out) was estimated at **`$0.00165`**, while switching to `nvidia/nemotron-3-ultra-550b-a55b:free` (`$0.15/M` in, `$0.60/M` out list) was **`$0.000736`**. Because `$0.000736 < $0.00165`, the switch was cheaper and allowed (`switched: true`).
- **Large warm prefix (50,000 tokens, `tests/router.test.mjs`):** Switching from warm Tier 2 (`nemotron`, `$0.000495` stay) to Tier 3 (`gemini-2.5-flash`, `$0.02025` cold-start write + output) costs more (`$0.02025 >= $0.000495`), so `evaluatePolicy()` blocks it (`no_switch_warm_cache_penalty`).

## 4. Context Integrity: Switches, Compaction, and `delegate_subtask`

- **Model switch:** Conversation messages remain in Pi's `AgentSession`, `turnsSinceLastSwitch` resets to `0`, `lastModelId` updates, and **provider-side prompt prefix cache is lost** on the new model (next call pays `1.25x` cache write).
- **Compaction (`session_compact`):** Sets `compactedSinceLastCall = true` and increments `compactionCount`; `isCacheWarm()` returns `false` on the next turn, resetting the warm-cache gate.
- **`delegate_subtask`:** Does **not** bypass safety safeguards—it passes its written spec (`goal`, `paths`, `contextSummary`, `constraints`) through the exact same `engine.suggest()` + `evaluatePolicy()` (including `sensitivePathFloors` and `costCeilingUsdPerTask`), routing `level: "subtask"` with `cacheWarm: false` without disturbing the parent session's warm prefix.
