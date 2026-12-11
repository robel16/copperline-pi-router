# Held-Out Evaluation Results (`swe-rebench/swe-rebench-leaderboard`)

All three configurations were evaluated on the exact 5 held-out tasks listed in [`HELDOUT.md`](HELDOUT.md) using Harbor (`0.28.0`) with `max_turns=15` and `n_concurrent=2`.

## Summary Comparison

| Config | Agent / Policy | Completed / Exceptions | Passed (`reward=1.0`) | Uncached Input Tokens | Cached Read Tokens | Cache Hit Rate | Output Tokens | Billed Cost (USD) | Model Switches |
| :--- | :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **Config A (`heldout-a`)** | `PinnedPi` (`google/gemini-2.5-flash`) | 5 / 0 | 0 / 5 | 281,358 | 547,534 | 66.1% | 18,425 | \$0.146896 | 0 |
| **Config B (`heldout-b`)** | `PinnedPi` (`openrouter/nvidia/nemotron-3.5-lightning:free`) | 5 / 0 | 0 / 5 | 102,661 | 359,040 | 77.8% | 8,339 | \$0.000000 | 0 |
| **Best (`heldout-best`)** | `RoutedPi` (`HeuristicEngine` + `policy.json` v1.0.0) | 5 / 0 | 0 / 5 | 96,568 | 173,380 | 64.2% | 2,179 | \$0.039619 | 4 |

- **Cost reduction vs. Config A:** **73.0%** (`$0.146896` -> `$0.039619`).
- **Held-out JSONL decision traces:** Saved in [`traces/heldout-best/`](traces/heldout-best/).

## Per-Task Breakdown

### Config A (`heldout-a` — Pinned `google/gemini-2.5-flash`)
| Task | Reward | Uncached In | Cached Read | Out | Billed Cost |
| :--- | :---: | ---: | ---: | ---: | ---: |
| `copier-org__copier-2646` | 0.0 | 27,788 | 77,059 | 791 | \$0.012626 |
| `nesquena__hermes-webui-330_interface` | 0.0 | 39,412 | 28,461 | 809 | \$0.014700 |
| `olofk__fusesoc-776_interface` | 0.0 | 54,626 | 171,104 | 7,055 | \$0.039158 |
| `pyinfra-dev__pyinfra-1679_interface` | 0.0 | 39,123 | 91,786 | 2,339 | \$0.020338 |
| `sigma67__ytmusicapi-909_interface` | 0.0 | 120,409 | 179,124 | 7,431 | \$0.060074 |

### Config B (`heldout-b` — Pinned `nvidia/nemotron-3.5-lightning:free`)
| Task | Reward | Uncached In | Cached Read | Out | Billed Cost |
| :--- | :---: | ---: | ---: | ---: | ---: |
| `copier-org__copier-2646` | 0.0 | 23,928 | 59,136 | 1,170 | \$0.000000 |
| `nesquena__hermes-webui-330_interface` | 0.0 | 0 | 0 | 0 | \$0.000000 |
| `olofk__fusesoc-776_interface` | 0.0 | 34,556 | 175,296 | 5,012 | \$0.000000 |
| `pyinfra-dev__pyinfra-1679_interface` | 0.0 | 9,476 | 4,224 | 524 | \$0.000000 |
| `sigma67__ytmusicapi-909_interface` | 0.0 | 34,701 | 120,384 | 1,633 | \$0.000000 |

### Best (`heldout-best` — `RoutedPi`)
| Task | Reward | Uncached In | Cached Read | Out | Billed Cost | Switches | Models Used (turns) |
| :--- | :---: | ---: | ---: | ---: | ---: | :---: | :--- |
| `copier-org__copier-2646` | 0.0 | 3,405 | 0 | 114 | \$0.001306 | 1 | `gemini-2.5-flash` (3), `nemotron-3-ultra-550b-a55b:free` (4) |
| `nesquena__hermes-webui-330_interface` | 0.0 | 75,479 | 173,380 | 1,269 | \$0.031018 | 0 | `gemini-2.5-flash` (13) |
| `olofk__fusesoc-776_interface` | 0.0 | 3,950 | 0 | 265 | \$0.001847 | 1 | `gemini-2.5-flash` (2), `nemotron-3-ultra-550b-a55b:free` (4) |
| `pyinfra-dev__pyinfra-1679_interface` | 0.0 | 4,894 | 0 | 284 | \$0.002178 | 1 | `gemini-2.5-flash` (3), `nemotron-3-ultra-550b-a55b:free` (4) |
| `sigma67__ytmusicapi-909_interface` | 0.0 | 8,840 | 0 | 247 | \$0.003269 | 1 | `gemini-2.5-flash` (4), `nemotron-3-ultra-550b-a55b:free` (4) |

Generated from raw Harbor outputs using [`scripts/summarize_runs.py`](scripts/summarize_runs.py).
