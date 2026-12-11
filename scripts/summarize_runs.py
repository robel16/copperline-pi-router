from __future__ import annotations

import json
import sys
from pathlib import Path


def summarize_job(job_dir: Path) -> dict:
    result_file = job_dir / "result.json"
    summary = {
        "job": job_dir.name,
        "trials": 0,
        "passed": 0,
        "exceptions": 0,
        "input_tokens": 0,
        "cache_read_tokens": 0,
        "output_tokens": 0,
        "billed_cost_usd": 0.0,
        "switches": 0,
        "tasks": [],
    }
    if result_file.exists():
        data = json.loads(result_file.read_text(encoding="utf-8"))
        stats = data.get("stats", {})
        summary["trials"] = stats.get("n_completed_trials", 0)
        summary["exceptions"] = stats.get("n_errored_trials", 0)

    for trial_dir in sorted(p for p in job_dir.iterdir() if p.is_dir()):
        t_res_file = trial_dir / "result.json"
        if not t_res_file.exists():
            continue
        t_res = json.loads(t_res_file.read_text(encoding="utf-8"))
        ver = t_res.get("verifier_result") or {}
        rewards = ver.get("rewards") or {}
        reward = float(rewards.get("reward", 0.0) or 0.0)
        if reward >= 1.0:
            summary["passed"] += 1
        exc = t_res.get("exception_info")

        in_tok = cache_tok = out_tok = switches = 0
        cost = 0.0
        models_used: dict[str, int] = {}

        pi_txt = trial_dir / "agent" / "pi.txt"
        if pi_txt.exists():
            for line in pi_txt.read_text(encoding="utf-8", errors="ignore").splitlines():
                if not line.strip():
                    continue
                try:
                    ev = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if ev.get("type") == "turn_end":
                    msg = ev.get("message") or {}
                    m_id = msg.get("model", "unknown")
                    models_used[m_id] = models_used.get(m_id, 0) + 1
                    u = msg.get("usage") or {}
                    in_tok += int(u.get("input", 0) or 0)
                    cache_tok += int(u.get("cacheRead", 0) or 0)
                    out_tok += int(u.get("output", 0) or 0)
                    c = u.get("cost") or {}
                    if isinstance(c, dict):
                        if not str(m_id).endswith(":free"):
                            cost += float(c.get("total", 0) or 0)

        trace_dir = trial_dir / "agent" / "router-traces"
        if trace_dir.exists():
            for tf in trace_dir.glob("*.jsonl"):
                for line in tf.read_text(encoding="utf-8", errors="ignore").splitlines():
                    if not line.strip():
                        continue
                    try:
                        rec = json.loads(line)
                        if rec.get("switched"):
                            switches += 1
                    except json.JSONDecodeError:
                        pass

        summary["input_tokens"] += in_tok
        summary["cache_read_tokens"] += cache_tok
        summary["output_tokens"] += out_tok
        summary["billed_cost_usd"] += cost
        summary["switches"] += switches
        summary["tasks"].append(
            {
                "task": trial_dir.name,
                "reward": reward,
                "exception": exc.get("exception_type") if isinstance(exc, dict) else None,
                "input_tokens": in_tok,
                "cache_read_tokens": cache_tok,
                "output_tokens": out_tok,
                "billed_cost_usd": round(cost, 6),
                "switches": switches,
                "models": models_used,
            }
        )

    summary["billed_cost_usd"] = round(summary["billed_cost_usd"], 6)
    return summary


if __name__ == "__main__":
    runs_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("routed-harness/runs")
    jobs = sys.argv[2:] or ["heldout-a", "heldout-b", "heldout-best"]
    out = [summarize_job(runs_dir / j) for j in jobs if (runs_dir / j).exists()]
    print(json.dumps(out, indent=2))
