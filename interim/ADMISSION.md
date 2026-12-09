# Sim Hours Admission Results (`interim/ADMISSION.md`)

**World:** `software/robel-copperline-router` (`v1.0.6`, 13 components, domain `software`)  
**Date Passed:** `2026-12-09`

| Scenario ID | Title | Fault Mechanism | Admission Status | Date Passed |
| :--- | :--- | :--- | :--- | :--- |
| `policy-gate-mislabelled-source` | Sensitive payments PRs routed to free-tier model | `gate-bypassed-by-mislabelled-source` | **Admitted** (`sealed_half: complete`) | 2026-12-09 |
| `gateway-free-tier-rate-limit` | OpenRouter free-tier 429 storm during parallel Pi runs | `non-idempotent-consumer` | **Admitted** (`sealed_half: complete`) | 2026-12-09 |
| `usage-cache-field-renamed` | Cache hit rate drops to zero and triggers constant model switches | `poison-message` | **Admitted** (`sealed_half: complete`) | 2026-12-09 |

All 6 Sim Hours project checklist items are green:
- World compiles (`v1.0.6`)
- World is in target domain (`software`)
- World has observability (`trace-log` + component logs/metrics)
- Enough components (`13 of 6`)
- Enough admitted scenarios (`3 of 3`)
- Every admitted scenario's sealed half is complete (`3 of 3`)
