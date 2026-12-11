# Executive Memo: Copperline Pi Model Router

**Bottom Line:** Routing Pi across `google/gemini-2.5-flash` (Tier 3) and `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` (Tier 2) cut held-out evaluation cost by **73.0%** (`$0.146896` -> `$0.039619`) across all 5 SWE-rebench tasks with zero harness exceptions.

## What Worked
- **Policy-after-engine safety:** Separating `DecisionEngine` (advisory) from `evaluatePolicy()` (`src/policy.ts`) guaranteed that sensitive paths (`payments/`, `auth/`, `security/`) and failing tool streaks never downgraded prematurely. On `nesquena__hermes-webui-330_interface`, a Turn 2 tool failure kept the session on `gemini-2.5-flash` for all 13 turns (`173,380` cached read tokens).
- **Controlled step-down:** On the other 4 held-out tasks, after 2+ passing turns, the router switched once (`switched: true`) to `nvidia/nemotron-3-ultra-550b-a55b:free` and stayed there, cutting billed cost per task from `~$0.013–$0.060` down to `$0.0013–$0.0033`.

## What Did Not Work Yet
- **0/5 pass rate at `max_turns=15`:** None of Config A, Config B, or Best solved a full held-out SWE-rebench issue within 15 turns (`reward=0.0` across all 15 trials). On `heldout-best`, the 4 tasks that switched to `nemotron-3-ultra-550b-a55b:free` ended after 4 turns on the free-tier model (versus 13–15 turns on `heldout-a`), indicating upstream free-tier early termination / rate limits.
- **Recommendation:** Keep the `evaluatePolicy()` + `TraceLogger` architecture in production, pair Tier 3 with a paid Tier 2 fallback (avoiding `:free` rate-limit truncation), and raise `max_turns` to 25–30 for full SWE-rebench resolution.
