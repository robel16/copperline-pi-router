# Held-Out Evaluation Results (`swe-rebench/swe-rebench-leaderboard`)

Evaluated on the exact 5 held-out tasks in [`HELDOUT.md`](HELDOUT.md) using `@earendil-works/pi-coding-agent` `1.8.0` and `harbor` `0.28.0` (`max_turns=15`, `n_concurrent=2`, adapter: [`harbor_routed_pi.py`](harbor_routed_pi.py)). Figures computed directly from raw Harbor logs by [`scripts/summarize_runs.py`](scripts/summarize_runs.py).

## Summary Comparison

| Metric | Config A (`heldout-a`) | Config B (`heldout-b`) | Best (`heldout-best`) |
| :--- | :---: | :---: | :---: |
| **Agent / Model** | `PinnedPi` (`google/gemini-2.5-flash`) | `PinnedPi` (`nemotron-3.5-lightning:free`) | `RoutedPi` (`HeuristicEngine` + `policy.json`) |
| **Tasks Passed (`reward=1.0`)** | **0 / 5** | **0 / 5** | **0 / 5** |
| **Total Billed Cost (USD)** | \$0.146896 | \$0.000000 | \$0.039619 |
| **Total Cost Split (Cached In / Uncached In / Output)** | \$0.016426 / \$0.084407 / \$0.046063 | \$0.000000 / \$0.000000 / \$0.000000 | \$0.005201 / \$0.028970 / \$0.005448 |
| **Cost per Passed Task (Total)** | **N/A (0/5 passed)** | **N/A (0/5 passed)** | **N/A (0/5 passed)** |
| **Cost per Passed Task (Cached In / Uncached In / Output)** | **N/A / N/A / N/A** | **N/A / N/A / N/A** | **N/A / N/A / N/A** |
| **Cache Hit Rate** | 66.1% (547,534 / 828,892) | 77.8% (359,040 / 461,701) | 64.2% (173,380 / 269,948) |
| **Median Latency per LLM Call (`p50`)** | 1,254 ms | 1,158 ms | 1,331 ms |
| **Mean / p95 Latency per LLM Call** | 1,823 / 4,545 ms | 1,780 / 5,344 ms | 2,266 / 7,012 ms |
| **Job Wall-Clock Time (Mean per Task)** | 637.0 s (254.1 s/task) | 528.3 s (202.2 s/task) | 532.2 s (180.1 s/task) |
| **Total Turns / Switches** | 65 / 0 | 58 / 0 | 41 / 4 |

## Where Best Underperforms Config A

1. **Higher per-call latency:** Best's median (`1,331 ms`), mean (`2,266 ms`), and p95 (`7,012 ms`) call latencies are all slower than Config A (`1,254 ms` median, `1,823 ms` mean, `4,545 ms` p95).
2. **Lower cache hit rate & early termination on switched tasks:** On the 4 tasks that switched to `nvidia/nemotron-3-ultra-550b-a55b:free`, Best recorded `0` cached read tokens (`64.2%` overall vs. `66.1%` on Config A) and stopped after 4 turns on the free endpoint (`41` total turns vs. `65` on Config A).
3. **No pass-rate improvement:** All configs scored `0/5` at `max_turns=15`, so Best's 73.0% billed cost drop (`$0.146896` -> `$0.039619`) does not demonstrate solved-task parity.

## Per-Task Breakdown

### Config A (`heldout-a`)
| Task | Passed | Wall (s) | Turns | Median / Mean Latency | Cached In / Uncached In / Out | Cost Split (C / U / O) | Total Cost |
| :--- | :---: | ---: | ---: | :---: | :---: | :---: | ---: |
| `copier-org__copier-2646` | 0 | 262.9 | 13 | 950 / 1,083 ms | 77,059 / 27,788 / 791 | \$0.002312 / \$0.008336 / \$0.001977 | \$0.012626 |
| `nesquena__hermes-webui-330_interface` | 0 | 206.1 | 10 | 1,133 / 1,318 ms | 28,461 / 39,412 / 809 | \$0.000854 / \$0.011824 / \$0.002022 | \$0.014700 |
| `olofk__fusesoc-776_interface` | 0 | 430.7 | 14 | 2,554 / 2,872 ms | 171,104 / 54,626 / 7,055 | \$0.005133 / \$0.016388 / \$0.017638 | \$0.039158 |
| `pyinfra-dev__pyinfra-1679_interface` | 0 | 160.1 | 13 | 1,082 / 1,197 ms | 91,786 / 39,123 / 2,339 | \$0.002754 / \$0.011737 / \$0.005848 | \$0.020338 |
| `sigma67__ytmusicapi-909_interface` | 0 | 210.9 | 15 | 2,087 / 2,365 ms | 179,124 / 120,409 / 7,431 | \$0.005374 / \$0.036123 / \$0.018578 | \$0.060074 |

### Config B (`heldout-b`)
| Task | Passed | Wall (s) | Turns | Median / Mean Latency | Cached In / Uncached In / Out | Cost Split (C / U / O) | Total Cost |
| :--- | :---: | ---: | ---: | :---: | :---: | :---: | ---: |
| `copier-org__copier-2646` | 0 | 286.1 | 15 | 1,089 / 1,451 ms | 59,136 / 23,928 / 1,170 | \$0 / \$0 / \$0 | \$0.000000 |
| `nesquena__hermes-webui-330_interface` | 0 | 117.5 | 4 | 163 / 163 ms | 0 / 0 / 0 | \$0 / \$0 / \$0 | \$0.000000 |
| `olofk__fusesoc-776_interface` | 0 | 251.2 | 16 | 2,726 / 2,726 ms | 175,296 / 34,556 / 5,012 | \$0 / \$0 / \$0 | \$0.000000 |
| `pyinfra-dev__pyinfra-1679_interface` | 0 | 232.2 | 7 | 973 / 973 ms | 4,224 / 9,476 / 524 | \$0 / \$0 / \$0 | \$0.000000 |
| `sigma67__ytmusicapi-909_interface` | 0 | 124.2 | 16 | 1,246 / 1,899 ms | 120,384 / 34,701 / 1,633 | \$0 / \$0 / \$0 | \$0.000000 |

### Best (`heldout-best`)
| Task | Passed | Wall (s) | Turns | Median / Mean Latency | Cached In / Uncached In / Out | Cost Split (C / U / O) | Total Cost | Switches |
| :--- | :---: | ---: | ---: | :---: | :---: | :---: | ---: | :---: |
| `copier-org__copier-2646` | 0 | 217.2 | 7 | 134 / 1,656 ms | 0 / 3,405 / 114 | \$0.000000 / \$0.001021 / \$0.000285 | \$0.001306 | 1 |
| `nesquena__hermes-webui-330_interface` | 0 | 192.4 | 13 | 2,645 / 3,406 ms | 173,380 / 75,479 / 1,269 | \$0.005201 / \$0.022644 / \$0.003173 | \$0.031018 | 0 |
| `olofk__fusesoc-776_interface` | 0 | 177.5 | 6 | 154 / 1,176 ms | 0 / 3,950 / 265 | \$0.000000 / \$0.001185 / \$0.000663 | \$0.001847 | 1 |
| `pyinfra-dev__pyinfra-1679_interface` | 0 | 162.0 | 7 | 602 / 1,441 ms | 0 / 4,894 / 284 | \$0.000000 / \$0.001468 / \$0.000710 | \$0.002178 | 1 |
| `sigma67__ytmusicapi-909_interface` | 0 | 151.2 | 8 | 2,426 / 2,486 ms | 0 / 8,840 / 247 | \$0.000000 / \$0.002652 / \$0.000617 | \$0.003269 | 1 |
