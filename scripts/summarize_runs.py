from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path


def _wall_sec(res: dict) -> float | None:
    s, f = res.get("started_at"), res.get("finished_at")
    if not s or not f:
        return None
    try:
        t0 = datetime.fromisoformat(s.replace("Z", "+00:00"))
        t1 = datetime.fromisoformat(f.replace("Z", "+00:00"))
        return round((t1 - t0).total_seconds(), 1)
    except ValueError:
        return None


def _percentile(vals: list[float], pct: float) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = min(len(s) - 1, int(round((pct / 100.0) * (len(s) - 1))))
    return s[idx]


def summarize_job(job_dir: Path) -> dict:
    result_file = job_dir / "result.json"
    summary = {
        "job": job_dir.name,
        "trials": 0,
        "passed": 0,
        "exceptions": 0,
        "wall_clock_sec": None,
        "mean_task_wall_clock_sec": 0.0,
        "total_turns": 0,
        "mean_call_latency_ms": 0,
        "median_call_latency_ms": 0,
        "p95_call_latency_ms": 0,
        "input_tokens": 0,
        "cache_read_tokens": 0,
        "cache_hit_rate_pct": 0.0,
        "output_tokens": 0,
        "cached_input_cost_usd": 0.0,
        "uncached_input_cost_usd": 0.0,
        "output_cost_usd": 0.0,
        "billed_cost_usd": 0.0,
        "cost_per_passed_task": {
            "total": None,
            "cached_input": None,
            "uncached_input": None,
            "output": None,
        },
        "switches": 0,
        "tasks": [],
    }
    if result_file.exists():
        data = json.loads(result_file.read_text(encoding="utf-8"))
        stats = data.get("stats", {})
        summary["trials"] = stats.get("n_completed_trials", 0)
        summary["exceptions"] = stats.get("n_errored_trials", 0)
        summary["wall_clock_sec"] = _wall_sec(data)

    all_latencies: list[float] = []
    task_walls: list[float] = []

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
        t_wall = _wall_sec(t_res)
        if t_wall is not None:
            task_walls.append(t_wall)

        in_tok = cache_tok = out_tok = switches = turns = 0
        c_cost = u_cost = o_cost = cost = 0.0
        models_used: dict[str, int] = {}
        t_latencies: list[float] = []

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
                    turns += 1
                    msg = ev.get("message") or {}
                    m_id = msg.get("model", "unknown")
                    models_used[m_id] = models_used.get(m_id, 0) + 1
                    dur = msg.get("durationMs")
                    if isinstance(dur, (int, float)) and dur > 0:
                        t_latencies.append(float(dur))
                        all_latencies.append(float(dur))
                    u = msg.get("usage") or {}
                    in_tok += int(u.get("input", 0) or 0)
                    cache_tok += int(u.get("cacheRead", 0) or 0)
                    out_tok += int(u.get("output", 0) or 0)
                    c = u.get("cost") or {}
                    if isinstance(c, dict) and not str(m_id).endswith(":free"):
                        c_cost += float(c.get("cacheRead", 0) or 0)
                        u_cost += float(c.get("input", 0) or 0)
                        o_cost += float(c.get("output", 0) or 0)
                        cost += float(c.get("total", 0) or 0)

        trace_dir = trial_dir / "agent" / "router-traces"
        if trace_dir.exists():
            for tf in trace_dir.glob("*.jsonl"):
                for line in tf.read_text(encoding="utf-8", errors="ignore").splitlines():
                    if not line.strip():
                        continue
                    try:
                        if json.loads(line).get("switched"):
                            switches += 1
                    except json.JSONDecodeError:
                        pass

        summary["total_turns"] += turns
        summary["input_tokens"] += in_tok
        summary["cache_read_tokens"] += cache_tok
        summary["output_tokens"] += out_tok
        summary["cached_input_cost_usd"] += c_cost
        summary["uncached_input_cost_usd"] += u_cost
        summary["output_cost_usd"] += o_cost
        summary["billed_cost_usd"] += cost
        summary["switches"] += switches
        summary["tasks"].append(
            {
                "task": trial_dir.name,
                "reward": reward,
                "wall_clock_sec": t_wall,
                "turns": turns,
                "mean_latency_ms": round(sum(t_latencies) / len(t_latencies)) if t_latencies else 0,
                "median_latency_ms": round(_percentile(t_latencies, 50)),
                "exception": exc.get("exception_type") if isinstance(exc, dict) else None,
                "input_tokens": in_tok,
                "cache_read_tokens": cache_tok,
                "output_tokens": out_tok,
                "cached_input_cost_usd": round(c_cost, 6),
                "uncached_input_cost_usd": round(u_cost, 6),
                "output_cost_usd": round(o_cost, 6),
                "billed_cost_usd": round(cost, 6),
                "switches": switches,
                "models": models_used,
            }
        )

    summary["cached_input_cost_usd"] = round(summary["cached_input_cost_usd"], 6)
    summary["uncached_input_cost_usd"] = round(summary["uncached_input_cost_usd"], 6)
    summary["output_cost_usd"] = round(summary["output_cost_usd"], 6)
    summary["billed_cost_usd"] = round(summary["billed_cost_usd"], 6)
    total_in = summary["input_tokens"] + summary["cache_read_tokens"]
    summary["cache_hit_rate_pct"] = (
        round((summary["cache_read_tokens"] / total_in) * 100.0, 1) if total_in > 0 else 0.0
    )
    summary["mean_task_wall_clock_sec"] = (
        round(sum(task_walls) / len(task_walls), 1) if task_walls else 0.0
    )
    summary["mean_call_latency_ms"] = (
        round(sum(all_latencies) / len(all_latencies)) if all_latencies else 0
    )
    summary["median_call_latency_ms"] = round(_percentile(all_latencies, 50))
    summary["p95_call_latency_ms"] = round(_percentile(all_latencies, 95))
    if summary["passed"] > 0:
        p = summary["passed"]
        summary["cost_per_passed_task"] = {
            "total": round(summary["billed_cost_usd"] / p, 6),
            "cached_input": round(summary["cached_input_cost_usd"] / p, 6),
            "uncached_input": round(summary["uncached_input_cost_usd"] / p, 6),
            "output": round(summary["output_cost_usd"] / p, 6),
        }
    return summary


if __name__ == "__main__":
    runs_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("routed-harness/runs")
    jobs = sys.argv[2:] or ["heldout-a", "heldout-b", "heldout-best"]
    out = [summarize_job(runs_dir / j) for j in jobs if (runs_dir / j).exists()]
    print(json.dumps(out, indent=2))
