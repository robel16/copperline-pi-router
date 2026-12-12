# Executive Memo: Copperline Pi Model Router

**Recommendation:** **Do not ship Best with `:free` fallback models as-is.** Keep the `RoutedPi` policy architecture in Copperline's harness, replace the `:free` Tier 2 target with a reliable paid Tier 2 model, and raise `max_turns` from 15 to 25–30 before production rollout.

## What Held-Out Results Actually Showed (`RESULTS.md`)
Across the 5 held-out SWE-rebench tasks (`max_turns=15`, `0` harness exceptions):
- **Pass rate:** **0 / 5 passed** across Config A (`google/gemini-2.5-flash`), Config B (`nemotron-3.5-lightning:free`), and Best (`RoutedPi`), so **cost per passed task is `N/A`** for all three.
- **Cost & usage:** Best reduced total billed spend by **73.0%** vs. Config A (**\$0.039619** vs. **\$0.146896**), using 41 total turns vs. 65 on Config A.
- **Where Best underperformed Config A:** Best had higher call latency (**2,266 ms** mean / **7,012 ms** p95 vs. **1,823 ms** / **4,545 ms** on Config A). On the 4 tasks that stepped down to `nvidia/nemotron-3-ultra-550b-a55b:free`, the free endpoint terminated after 4 turns with `0` cached read tokens, whereas Config A ran 13–15 turns with 66.1% cache reuse. On `nesquena__hermes-webui-330_interface`, a Turn 2 tool failure held Best on Tier 3 for all 13 turns (`173,380` cached tokens).

## What Engineers Will See & How to Turn Routing Off
- **In-session visibility:** At `agent_end`, Pi prints the `Copperline Router Receipt` (policy version, model mix, switch count, cache hit rate, billed cost, and Config A pinned estimate), and writes per-turn decisions to `traces/<sessionId>.jsonl`.
- **Inspect or swap engines:** Run `/route` in Pi to inspect active policy/engine, or `/route engine heuristic|classifier` (or set `PI_ROUTER_ENGINE=classifier`).
- **Turn routing off immediately:**
  - **Inside a Pi session:** run `/route off` — immediately disables routing and pins Pi back to `policy.pinnedBaselineModel` (`gemini-2.5-flash`).
  - **Globally / in CI / Harbor:** set `PI_ROUTER_DISABLED=1` in the environment (or omit `--extension` / use `PinnedPi`).
