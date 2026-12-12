# Held-Out Evaluation Results (`swe-rebench/swe-rebench-leaderboard`)

All three configurations were evaluated on the exact 5 held-out tasks in [`HELDOUT.md`](HELDOUT.md) using Harbor (`0.28.0`) with `max_turns=15` and `n_concurrent=2`.

## Summary Comparison

| Metric | Config A (`heldout-a`) | Config B (`heldout-b`) | Best (`heldout-best`) |
| :--- | :---: | :---: | :---: |
| **Agent / Model** | `PinnedPi` (`google/gemini-2.5-flash`) | `PinnedPi` (`nemotron-3.5-lightning:free`) | `RoutedPi` (`HeuristicEngine` + `policy.json`) |
| **Completed / Exceptions** | 5 / 0 | 5 / 0 | 5 / 0 |
| **Passed (`reward=1.0`)** | **0 / 5** | **0 / 5** | **0 / 5** |
| **Job Wall-Clock Time** | 637.0 s (10m 37s) | 528.3 s (8m 48s) | 532.2 s (8m 52s) |
| **Total Turns** | 65 | 58 | 41 |
| **Call Latency (Mean / p50 / p95)** | 1,823 / 1,254 / 4,545 ms | 1,780 / 1,158 / 5,344 ms | 2,266 / 1,331 / 7,012 ms |
| **Uncached Input Tokens** | 281,358 | 102,661 | 96,568 |
| **Cached Read Tokens** | 547,534 (66.1%) | 359,040 (77.8%) | 173,380 (64.2%) |
| **Output Tokens** | 18,425 | 8,339 | 2,179 |
| **Total Billed Cost (USD)** | \$0.146896 | \$0.000000 | \$0.039619 |
| **Cost per Passed Task** | **N/A (0 / 5 passed)** | **N/A (0 / 5 passed)** | **N/A (0 / 5 passed)** |
| **Model Switches** | 0 | 0 | 4 |

## Where Best Underperforms Config A

1. **Higher call latency:** Best's mean call latency (**2,266 ms**, p95 **7,012 ms**) is slower than Config A (**1,823 ms**, p95 **4,545 ms**), driven by slower OpenRouter `:free` responses and `nesquena__hermes-webui-330_interface` (3,406 ms mean).
2. **Early termination & lost cache reuse after switching:** On the 4 tasks where Best switched to `nvidia/nemotron-3-ultra-550b-a55b:free`, the session stopped after 4 turns on the free model (41 total turns in Best vs. 65 in Config A) and recorded **0 cached read tokens** on those 4 tasks, compared to 66.1% cache reuse on Config A.
3. **Pass-rate parity:** Best did **not** improve pass rate (`0 / 5` across all configs at `max_turns=15`), so the 73.0% billed cost reduction (`$0.146896` -> `$0.039619`) cannot be claimed as equivalent task-solving performance.

## Per-Task Breakdown

### Config A (`heldout-a` — Pinned `google/gemini-2.5-flash`)
| Task | Reward | Wall (s) | Turns | Mean Latency | Uncached In | Cached Read | Out | Billed Cost |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `copier-org__copier-2646` | 0.0 | 262.9 | 13 | 1,083 ms | 27,788 | 77,059 | 791 | \$0.012626 |
| `nesquena__hermes-webui-330_interface` | 0.0 | 206.1 | 10 | 1,318 ms | 39,412 | 28,461 | 809 | \$0.014700 |
| `olofk__fusesoc-776_interface` | 0.0 | 430.7 | 14 | 2,872 ms | 54,626 | 171,104 | 7,055 | \$0.039158 |
| `pyinfra-dev__pyinfra-1679_interface` | 0.0 | 160.1 | 13 | 1,197 ms | 39,123 | 91,786 | 2,339 | \$0.020338 |
| `sigma67__ytmusicapi-909_interface` | 0.0 | 210.9 | 15 | 2,365 ms | 120,409 | 179,124 | 7,431 | \$0.060074 |

### Config B (`heldout-b` — Pinned `nvidia/nemotron-3.5-lightning:free`)
| Task | Reward | Wall (s) | Turns | Mean Latency | Uncached In | Cached Read | Out | Billed Cost |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `copier-org__copier-2646` | 0.0 | 286.1 | 15 | 1,451 ms | 23,928 | 59,136 | 1,170 | \$0.000000 |
| `nesquena__hermes-webui-330_interface` | 0.0 | 117.5 | 4 | 163 ms | 0 | 0 | 0 | \$0.000000 |
| `olofk__fusesoc-776_interface` | 0.0 | 251.2 | 16 | 2,726 ms | 34,556 | 175,296 | 5,012 | \$0.000000 |
| `pyinfra-dev__pyinfra-1679_interface` | 0.0 | 232.2 | 7 | 973 ms | 9,476 | 4,224 | 524 | \$0.000000 |
| `sigma67__ytmusicapi-909_interface` | 0.0 | 124.2 | 16 | 1,899 ms | 34,701 | 120,384 | 1,633 | \$0.000000 |

### Best (`heldout-best` — `RoutedPi`)
| Task | Reward | Wall (s) | Turns | Mean Latency | Uncached In | Cached Read | Out | Billed Cost | Switches | Models (turns) |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | :--- |
| `copier-org__copier-2646` | 0.0 | 217.2 | 7 | 1,656 ms | 3,405 | 0 | 114 | \$0.001306 | 1 | `gemini-2.5-flash` (3), `nemotron-3-ultra-550b-a55b:free` (4) |
| `nesquena__hermes-webui-330_interface` | 0.0 | 192.4 | 13 | 3,406 ms | 75,479 | 173,380 | 1,269 | \$0.031018 | 0 | `gemini-2.5-flash` (13) |
| `olofk__fusesoc-776_interface` | 0.0 | 177.5 | 6 | 1,176 ms | 3,950 | 0 | 265 | \$0.001847 | 1 | `gemini-2.5-flash` (2), `nemotron-3-ultra-550b-a55b:free` (4) |
| `pyinfra-dev__pyinfra-1679_interface` | 0.0 | 162.0 | 7 | 1,441 ms | 4,894 | 0 | 284 | \$0.002178 | 1 | `gemini-2.5-flash` (3), `nemotron-3-ultra-550b-a55b:free` (4) |
| `sigma67__ytmusicapi-909_interface` | 0.0 | 151.2 | 8 | 2,486 ms | 8,840 | 0 | 247 | \$0.003269 | 1 | `gemini-2.5-flash` (4), `nemotron-3-ultra-550b-a55b:free` (4) |

Generated from raw Harbor outputs using [`scripts/summarize_runs.py`](scripts/summarize_runs.py).
