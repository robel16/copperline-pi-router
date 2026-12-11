# Observed Failures & Mitigations

Every failure below was directly observed during local and Harbor smoke runs before held-out evaluation:

1. **Docker `XDG_CONFIG_HOME` broke Harbor's default `nvm` install (`tuning-smoke`)**
   - *Symptom:* `bash: line 1: /root/.nvm/nvm.sh: No such file or directory` (`NonZeroAgentExitCodeError`).
   - *Cause:* `swe-rebench` images set `XDG_CONFIG_HOME=/workspace/.config`, causing `nvm`'s installer to install into `/workspace/.config/nvm` while Harbor's `Pi` runner sourced `$HOME/.nvm/nvm.sh`.
   - *Fix:* `PinnedPi` and `RoutedPi` in `harbor_routed_pi.py` install Node `v22.19.0` directly from `nodejs.org` `.tar.gz` and create `$HOME/.nvm/nvm.sh`.

2. **Node version mismatch on `@earendil-works/pi-coding-agent@1.8.0` (`tuning-smoke-5`)**
   - *Symptom:* `EBADENGINE` (`required: { node: '>=22.19.0' }, current: { node: 'v22.14.0' }`).
   - *Fix:* Pinned `_NODE_VERSION = "v22.19.0"` in `harbor_routed_pi.py`.

3. **Retired model IDs in Pi `1.8.0` catalog (`tuning-smoke-6`, `google-smoke`)**
   - *Symptom:* `google/gemini-2.5-pro` mapped to retired `google/gemini-2.5-pro-preview` (OpenRouter `404`), and Google AI Studio rejected `gemini-2.5-pro` for new keys (`404`).
   - *Fix:* Updated `policy.json` to verified live models (`gemini-3.8-flash`, `gemini-3.1-flash-lite` on `google`; `nvidia/nemotron-3.5-lightning:free` on `openrouter`).

4. **Upstream credit / capacity limits (`tuning-smoke-7`, `google-smoke`)**
   - *Symptom:* OpenRouter returned `402: in_flight_budget_exhausted` on Turn 1 of `tuning-smoke-7`; Google AI Studio returned `503: UNAVAILABLE` during peak demand on `gemini-3.8-flash` and `gemini-3.1-flash-lite`.
   - *Mitigation:* Added `google` free-tier models alongside `openrouter` free-tier fallbacks; documented in `KNOWN_GAPS.md`.
