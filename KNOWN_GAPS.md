# Known Gaps

1. **Zero task passes at `max_turns=15`:** In `heldout-a`, `heldout-b`, and `heldout-best`, all 5 SWE-rebench tasks scored `0.0` within the 15-turn budget (`RESULTS.md`). Higher turn budgets (`25–30`) and non-free-tier Tier 2 endpoints are needed to evaluate pass-rate parity alongside cost savings.
2. **Free-tier early stops:** On `heldout-b`, `nesquena__hermes-webui-330_interface` returned `0` tokens across 4 turns; on `heldout-best`, the 4 tasks that switched to `nvidia/nemotron-3-ultra-550b-a55b:free` terminated after 4 turns on that model.
3. **Provider capacity & rate limits:** Google AI Studio free tier returned `503 UNAVAILABLE` on `gemini-3.8-flash` / `gemini-3.1-flash-lite` during peak load, and low-balance OpenRouter accounts hit `402 in_flight_budget_exhausted` on paid models.
4. **Sub-task isolation:** `delegate_subtask` evaluates routing policy and logs the sub-task trace record rather than spawning a separate child `AgentSession` subprocess.
5. **Prefix token estimation:** `before_provider_request` estimates prefix tokens via `Math.round(JSON.stringify(payload).length / 4)` rather than a model-specific tokenizer.
