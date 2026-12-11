# Design: Copperline Pi Model Router

## 1. Where Routing Hooks Into Pi (`1.8.0`)

Inspection of `@earendil-works/pi-coding-agent` (`dist/core/agent-session.js` and `dist/core/agent-loop.js`) shows that `pi.setModel(model)` mutates `this.agent.state.model`, and `AgentSession._installAgentRequestProjection()` re-reads `this.agent.state.model` inside `prepareRequest()` right before `streamAssistantResponse()`. Because `turn_start` fires before `prepareRequest()`, calling `pi.setModel()` and `pi.setThinkingLevel()` inside `turn_start` takes effect on the **very next LLM call** without restarting the session or mutating the prompt prefix.

`before_provider_request` is used strictly read-only to estimate prefix token size from payload byte length (`Math.round(bytes / 4)`) and returns `undefined` so prefix caching is never broken by request rewriting.

## 2. Clean Separation: Policy vs. Decision Engine

```
SessionFeatures ──▶ DecisionEngine.suggest() ──▶ EngineSuggestion
                                                        │
                                                        ▼
                                            evaluatePolicy(policy, features, suggestion)
                                                        │
                                                        ▼
                                                 PolicyDecision ──▶ pi.setModel() + TraceLogger
```

- **Decision engines** (`HeuristicEngine`, `ClassifierEngine`) are interchangeable behind `DecisionEngine` (`src/types.ts`). Swapping via `/route engine heuristic|classifier` or `PI_ROUTER_ENGINE` changes only the advisory suggestion.
- **Policy (`src/policy.ts`)** runs **after** engine advice and cannot be bypassed by prompt injection or low-confidence classifier output:
  1. **Run-signal step-up:** Escalates tier on `consecutiveToolFailures >= 2`, `repeatedFileEdits >= 3`, or `turnsWithoutProgress >= 2`.
  2. **Sensitive-path floors:** `requiredFloorForPaths()` enforces Tier 3 for `payments/`, `auth/`, `security/` and Tier 2 for `ledger/` regardless of engine output.
  3. **Cost ceiling:** Caps non-floor turns at Tier 1 once remaining budget drops within `$0.10` of `$1.50`.
  4. **Step-down discipline:** Requires `consecutivePassingTurns >= 2` before stepping down on interactive turns.
  5. **Cooldown & warm-cache gate:** Blocks switches within `switchCooldownTurns: 2` or whenever `switchEstimateUsd >= stayEstimateUsd` on a warm prefix (`msSinceLastCall < cacheTtlSeconds * 1000` and not compacted).

## 3. Sub-Task Delegation (`delegate_subtask`)

For focused sub-tasks (`src/index.ts`), `delegate_subtask` accepts a structured spec (`goal`, `paths`, `contextSummary`, `constraints`) and evaluates `level: "subtask"` independently through the same engine + policy pipeline—so short lookup sub-tasks on non-sensitive paths route to Tier 1 without breaking the parent session's warm prefix cache.
