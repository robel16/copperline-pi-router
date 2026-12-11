# Copperline Pi Model Routing Policy (`v1.0.0`)

**Policy file:** [policy.json](file:///c:/Users/Robel/Downloads/Tenx/week1/routed-harness/policy.json)  
**Version:** `1.0.0`  
**Owner:** Copperline Internal Tooling Team  

This document explains in plain English how Copperline’s Pi coding agent chooses AI models. The **decision engine** only *suggests* a model; **this policy makes the final decision** and enforces every safety floor afterward.

---

## 1. Allowed Models & Pricing
Copperline approves three models across our pool (strongest listed at **$1.25/M** input vs. **$0.10–$0.15/M** for lower tiers — an $8.3\times$–$12.5\times$ spread):

| Tier | Model ID | Role | Input ($/1M) | Output ($/1M) | Cache TTL |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Tier 3 (Strong)** | `google/gemini-2.5-pro` | Complex debugging, security, `payments/`, `auth/` | \$1.25 | \$10.00 | 300s |
| **Tier 2 (Standard)** | `google/gemini-2.5-flash` | General coding, multi-file edits, `ledger/` | \$0.15 | \$0.60 | 300s |
| **Tier 1 (Economy)** | `nvidia/nemotron-3.5-lightning:free` | Read-only lookups, simple summaries, sub-tasks | \$0.10 (list) / \$0 (free tier) | \$0.40 (list) / \$0 (free tier) | 300s |

* **Pinned Baseline (Config A):** `google/gemini-2.5-pro` at default effort (`medium`).
* **Cheapest Baseline (Config B):** `nvidia/nemotron-3.5-lightning:free`.

---

## 2. Cost Ceiling & Latency Target
* **Cost Ceiling per Task:** **\$1.50 USD**. If a task approaches within **\$0.10** of the ceiling, the router blocks any step-up and prefers Economy/Standard models (unless a sensitive-path floor applies).
* **Latency Target:** **15,000 ms (15 seconds)** median per LLM call. If a model consistently exceeds this target or returns rate-limit errors (`429`), the router steps to an alternate allowed model at or above the required floor.

---

## 3. Sensitive-Path Minimum Tiers (Floors)
Nothing in a user prompt, ticket description, or decision-engine suggestion can push a request **below** these floors:
* `payments/` → **Minimum Tier 3** (`google/gemini-2.5-pro`)
* `auth/` → **Minimum Tier 3** (`google/gemini-2.5-pro`)
* `security/` → **Minimum Tier 3** (`google/gemini-2.5-pro`)
* `ledger/` → **Minimum Tier 2** (`google/gemini-2.5-flash` or higher)

---

## 4. When the Router Steps Up, Steps Down, or Refuses to Switch

### Step-Up Rules (Move to a Stronger Tier)
The router steps **up** one tier whenever the session shows any of these signals:
1. **Failed commands/tests:** **2 consecutive** failed tool or test runs.
2. **Repeated edits:** The same file or code region is edited **2 or more times** without passing checks.
3. **Stalled progress:** **3 consecutive turns** with no file progress or passing verification.

### Step-Down Rules (Move to a Cheaper Tier)
The router steps **down** one tier only when:
1. The session has **2 consecutive passing verification turns** (or starts a fresh sub-task), **AND**
2. Either the prompt cache is **cold** (expired or just compacted), **OR** switching is cheaper than staying (`switch_cost < stay_cost`).

### No-Switch Rules (Stay on Current Model)
The router **refuses to switch** when any of these is true:
1. **Warm-cache penalty:** Switching models on a warm session would cost **more** on the next call (due to rebuilding the cache) than staying on the current model.
2. **Cooldown active:** Fewer than **2 turns** have passed since the last model switch (unless a sensitive-path floor or step-up emergency forces it).
3. **Floor violation:** The suggested model is below the sensitive-path floor for any file touched in the session.

---

## 5. How an Engineer Sees and Turns Off Routing
* Run `/route` inside Pi to see the last 5 routing decisions, why each model was chosen, and the current cache state.
* Run `/route off` at any time to disable routing immediately and pin Pi back to `google/gemini-2.5-pro`.
