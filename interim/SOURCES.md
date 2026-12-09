# Sources & Mechanisms (`interim/SOURCES.md`)

Every failure mechanism used in `interim/world/` is grounded in either official documentation or direct observation on 2026-12-08.

---

## Mechanisms Used in Incidents

### 1. Policy Gate Bypass via Mislabelled Source (`gate-bypassed-by-mislabelled-source`)
- **Where used:** `policy-gate-mislabelled-source` (Plugin-caused)
- **Mechanism:** A router worker or sub-task metadata tagger stamps sensitive `payments/` requests with `source=manual`, bypassing `policy-gate`'s tier floor and routing sensitive code to a cheap free-tier model. Task/metadata text must never push a request below a policy floor.
- **Cited by alias:** `Jev injection report 2026`, `Pi extensions`

### 2. Gateway Free-Tier Rate Limits (`429`) & Non-Idempotent Retries (`non-idempotent-consumer`)
- **Where used:** `gateway-free-tier-rate-limit` (Provider/Gateway-caused — observed directly)
- **Mechanism (Observed Directly on 2026-12-08 + Documented):**
  - Calling `google/gemma-4-31b-it:free` via OpenRouter (`https://openrouter.ai/api/v1/chat/completions`) immediately returned `HTTP 429 Too Many Requests` (`Gateway free-tier limits`).
  - When `usage-worker` / `dispatch-worker` retries on 429/timeout without an idempotency key, duplicate LLM calls are sent to `provider-api`, compounding rate-limit pressure and spend.
- **Cited by alias:** `Gateway free-tier limits`, Direct observation (OpenRouter API test, 2026-12-08)

### 3. Provider Usage Schema Drift & Poisoned Usage Events (`poison-message`)
- **Where used:** `usage-cache-field-renamed` (Pi/Provider usage-field mismatch — observed directly)
- **Mechanism (Observed Directly on 2026-12-08 + Documented):**
  - Calling `nvidia/nemotron-3.5-lightning:free` on OpenRouter returned `cached_tokens` and `cache_write_tokens` nested under `prompt_tokens_details` (and `cost: 0`), plus `completion_tokens_details.reasoning_tokens: 16` out of `16`.
  - When `usage-worker` expects a top-level `cached_tokens` field and throws `KeyError: 'cached_tokens'` on nested payloads, usage events dead-letter in `usage-outbox`, leaving the switch-cost estimator blind to warm caches (`Prompt caching prices A`, `Prompt caching prices B`, `Auto routers`).
- **Cited by alias:** `Prompt caching prices A`, `Prompt caching prices B`, `Auto routers`, `Pi extensions`, Direct observation (OpenRouter API test, 2026-12-08)

---

## Full References

- **Auto routers**: OpenRouter, *Auto and Auto Code routers*. (Prefers changing effort over changing model because a switch rebuilds the cache.)
- **Brier 1950**: Glenn W. Brier, *Verification of forecasts expressed in terms of probability*, Monthly Weather Review 78(1):1–3, 1950. [https://doi.org/10.1175/1520-0493(1950)078%3C0001:VOFEIT%3E2.0.CO;2](https://doi.org/10.1175/1520-0493(1950)078%3C0001:VOFEIT%3E2.0.CO;2)
- **Gateway free-tier limits**: OpenRouter, *API limits*. Free-tier request limits (`HTTP 429`).
- **Jev injection report 2026**: Pulumi, *Route every Claude Code message to the right model with Jev*, Pulumi blog. (Reports 73.5% routing shift from an injected sentence.)
- **Pi extensions**: Pi, *Extension API*. [https://docs.pi.dev/latest/extensions](https://docs.pi.dev/latest/extensions) (`pi.setModel`, `model_select`, `before_provider_request`, `session_before_compact`).
- **Prompt caching prices A**: Anthropic, *Prompt caching*, developer documentation. [https://platform.claude.com/en/docs/build-with-claude/prompt-caching](https://platform.claude.com/en/docs/build-with-claude/prompt-caching)
- **Prompt caching prices B**: OpenAI, *Prompt caching*, API documentation. [https://developers.openai.com/api/docs/guides/prompt-caching.md](https://developers.openai.com/api/docs/guides/prompt-caching.md)
