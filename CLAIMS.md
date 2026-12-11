# Claims & Evidence

| Claim | Evidence |
| :--- | :--- |
| **1. Routing cuts billed cost by 73.0% vs. pinned Tier 3 (`$0.146896` -> `$0.039619`) across the 5 held-out tasks.** | [`RESULTS.md`](RESULTS.md) & [`scripts/summarize_runs.py`](scripts/summarize_runs.py) comparing `heldout-a` and `heldout-best`. |
| **2. Policy floors and step-down discipline cannot be bypassed by engine suggestions.** | Unit tests 1 & 2 in [`tests/router.test.mjs`](tests/router.test.mjs) (`npm.cmd test`: 6/6 pass) and live trace [`nesquena__hermes-webui-330_inter__e34mcDE.jsonl`](traces/heldout-best/nesquena__hermes-webui-330_inter__e34mcDE.jsonl) (held `gemini-2.5-flash` on Turn 2 when `consecutiveToolFailures: 1`). |
| **3. Model switches take effect on the very next LLM call inside Pi `1.8.0`.** | Verified in `AgentSession` (`dist/core/agent-session.js`) + unit test 6 in [`tests/router.test.mjs`](tests/router.test.mjs) + live switches on 4 of 5 held-out tasks in [`traces/heldout-best/`](traces/heldout-best/). |
| **4. Warm-cache gating avoids thrashing and preserves high prefix cache reuse.** | `heldout-best` achieved 64.2% cache hit rate overall (`173,380` cached tokens on `nesquena__hermes-webui-330_interface`), and [`pi-1796991481158.jsonl`](runs/heldout-smoke-best/copier-org__copier-2646__ZjmycVb/agent/router-traces/pi-1796991481158.jsonl) achieved `35,072` cached tokens on `nemotron-3-ultra-550b-a55b:free` after switching once. |
| **5. Decision engines are swappable behind `DecisionEngine` without touching policy.** | Unit test 5 in [`tests/router.test.mjs`](tests/router.test.mjs) swaps `HeuristicEngine` and `ClassifierEngine` under identical `evaluatePolicy()`. |
