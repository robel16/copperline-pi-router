# Copperline Pi Router (`copperline-pi-router`)

A cache-aware, policy-governed model router extension for `@earendil-works/pi-coding-agent` (`1.8.0`), evaluated through `harbor` (`0.28.0`) on SWE-rebench tasks.

## Architecture Overview

- **Policy (`policy.json`, `POLICY.md`, `src/policy.ts`):** Enforces allowed models, sensitive-path tier floors (`payments/`, `auth/`, `security/` -> Tier 3; `ledger/` -> Tier 2) **after** decision-engine advice, per-task cost ceiling (`$1.50`), step-up on repeated failures/edits, step-down discipline, switch cooldown, and warm-cache no-switch gating.
- **Swappable Decision Engines (`src/engines/`):**
  - `HeuristicEngine` (`src/engines/heuristic.ts`): zero-LLM deterministic signal scoring.
  - `ClassifierEngine` (`src/engines/classifier.ts`): calls `nvidia/nemotron-3.5-lightning:free` on OpenRouter with automatic fallback to `HeuristicEngine`.
- **Cache Economics (`src/economics.ts`):** Prices staying on a warm prefix (`cachedReadMultiplier: 0.25`) vs. switching (`cacheWriteMultiplier: 1.25` + cold-start miss) and resets warm-cache state on `session_compact`.
- **Trace & Receipts (`src/trace.ts`, `src/index.ts`):** Emits one JSONL record per decision in `traces/<sessionId>.jsonl` and prints a `Copperline Router Receipt` at `agent_end` with a Config A pinned-baseline cost estimate.

## Isolated Local Setup & Tests

1. Install dependencies locally (never modifies global `~/.pi`):
   ```powershell
   .\scripts\install-pi-isolated.ps1
   ```
2. Run the unit test suite (`node --test`):
   ```powershell
   npm.cmd test
   ```
3. Run Pi locally in isolation with the router extension:
   ```powershell
   Get-Content .\.env | ForEach-Object { if ($_ -match '^([^=]+)=(.*)$') { Set-Item -Path "env:$($matches[1])" -Value $matches[2] } }
   $env:PI_CODING_AGENT_DIR = "$PWD\.pi-isolated"
   $env:PI_ROUTER_SESSION_ID = "local-check"

   "Fix src/payments/refund.ts: reply with OK only." | .\node_modules\.bin\pi.cmd `
     --extension .\src\index.ts `
     --provider google `
     --model gemini-3.1-flash-lite `
     --print --no-session
   ```

## Running Through Harbor

`harbor_routed_pi.py` provides `PinnedPi` (stock Pi for Config A / Config B baselines) and `RoutedPi` (loads `--extension /tmp/routed-harness/src/index.ts` and symlinks traces to `/logs/agent/router-traces`).

```powershell
$env:PYTHONPATH = "$PWD"

# Best (routed plugin)
..\.venv\Scripts\harbor.exe run `
  --env-file .\.env `
  --dataset ibragim-badertdinov/swe-rebench-07-2026 `
  --agent harbor_routed_pi:RoutedPi `
  --model google/gemini-3.8-flash `
  --n-tasks 1 `
  --jobs-dir runs `
  --job-name best-run
```
