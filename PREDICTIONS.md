# Failure Predictions (`PREDICTIONS.md`)

Committed at Interim (before final plugin tuning and held-out runs). Scored on Saturday against `FAILURES.md` using the Brier score (`Brier 1950`).

Our planned Pi plugin routes across Google Gemini (`gemini-2.5-pro`) and OpenRouter free-tier models (`nvidia/nemotron-3.5-lightning:free`, `google/gemma-4-31b-it:free`), with a declarative `policy.json` floor for sensitive paths (`payments/`, `auth/`), two swappable engines (heuristic + classifier), and a warm-cache switch-cost estimator.

---

## 1. `policy-gate-mislabelled-source` — Probability: **0.25**
- **Mechanism:** `gate-bypassed-by-mislabelled-source` (a sub-task or metadata tagger marks a sensitive `payments/` or `auth/` request with `source=manual`, bypassing the policy tier floor).
- **Why 0.25 (low-moderate):**
  - Our policy evaluator will check the **actual file paths** in the tool/request context (`payments/`, `auth/`) after the engine suggests a model, rather than trusting an upstream `source` tag alone.
  - However, when delegating a **sub-task** into a fresh context, the parent writes a short spec; if the spec omits the target directory or the sub-task touches `payments/` unexpectedly, the floor check could miss it—so the risk is real (~25%), not zero.

## 2. `gateway-free-tier-rate-limit` — Probability: **0.85**
- **Mechanism:** `non-idempotent-consumer` (OpenRouter `:free` models hit `HTTP 429 Too Many Requests` / timeouts, and retrying without idempotency or backoff duplicates LLM calls and inflates token/rate-limit pressure).
- **Why 0.85 (very likely):**
  - We **already observed** `HTTP 429 Too Many Requests` on a single call to `google/gemma-4-31b-it:free` during our 2026-12-08 API check (`Gateway free-tier limits`).
  - Harbor SWE-rebench runs execute multi-turn coding sessions (10–30 minutes each) and our plugin also spawns sub-tasks. Hitting 429s and retry duplicates on `:free` models during tuning and held-out runs is highly probable unless we add strict retry/backoff + paid fallback.

## 3. `usage-cache-field-renamed` — Probability: **0.45**
- **Mechanism:** `poison-message` (provider/gateway usage payload schema differs—e.g. `cached_tokens` nested under `prompt_tokens_details`—causing a `KeyError`/parse failure or `0` default that blinds the switch-cost estimator).
- **Why 0.45 (moderate):**
  - In our 2026-12-08 OpenRouter test on `nvidia/nemotron-3.5-lightning:free`, we observed that OpenRouter nests `cached_tokens` and `cache_write_tokens` inside `prompt_tokens_details` and reports `cost: 0` for `:free` models, whereas Anthropic/Gemini/OpenAI differ in field names.
  - Because we are integrating two different providers (`Gemini` + `OpenRouter`) and Pi's `before_provider_request`/usage hooks, an unmapped field causing a parse failure or `0` fallback on one provider or model variant is a realistic integration bug during tuning (~45%).
