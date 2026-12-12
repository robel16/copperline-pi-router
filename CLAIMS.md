# Claims & Evidence

| Claim | Calibrated Scope & Evidence |
| :--- | :--- |
| **1. Routing reduced billed API spend by 73.0% vs. Config A (`$0.146896` -> `$0.039619`), but both scored 0/5 passes at `max_turns=15`.** | [`RESULTS.md`](RESULTS.md) & [`scripts/summarize_runs.py`](scripts/summarize_runs.py). Cost savings reflect fewer turns (41 vs. 65) and `:free` tier usage—not solved-task parity (`cost_per_passed_task: N/A`). |
| **2. Policy floors, latency target, and step-down discipline are enforced *after* engine advice.** | [`src/policy.ts`](src/policy.ts) + [`tests/router.test.mjs`](tests/router.test.mjs) (7/7 pass, including adversarial Tier 1 suggestion on `payments/` and `latency_target_step_down`). Live trace [`nesquena__hermes-webui-330_inter__e34mcDE.jsonl`](traces/heldout-best/nesquena__hermes-webui-330_inter__e34mcDE.jsonl) held `gemini-2.5-flash` on Turn 2 when `consecutiveToolFailures: 1`. |
| **3. `pi.setModel()` in `turn_start` takes effect on the very next LLM call.** | Verified in `AgentSession` (`prepareRequest()` reads `this.agent.state.model`), unit test 6, and 4 live model switches in [`traces/heldout-best/`](traces/heldout-best/). |
| **4. Warm-cache gating avoids thrashing when prefix size makes switching more expensive.** | Verified in [`src/economics.ts`](src/economics.ts) (`0.25x` stay vs. `1.25x` switch) and unit test 3 (50k warm prefix blocked by `no_switch_warm_cache_penalty`). Note: on the 4 held-out tasks that switched to `:free`, `cacheRead` was `0`. |
| **5. Interim predictions were calibrated against final failures (`Brier = 0.1292`).** | [`PREDICTIONS.md`](PREDICTIONS.md) scored against [`FAILURES.md`](FAILURES.md) (`0.0625`, `0.0225`, `0.3025` -> mean `0.1292`). |
