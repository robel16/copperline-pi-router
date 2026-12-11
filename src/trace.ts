import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TraceRecord } from "./types.ts";

export class TraceLogger {
  readonly filePath: string;
  private readonly records: TraceRecord[] = [];

  constructor(tracesDir: string, sessionId: string) {
    mkdirSync(tracesDir, { recursive: true });
    const safeId = sessionId.replace(/[^a-zA-Z0-9._-]/g, "_");
    this.filePath = join(tracesDir, `${safeId}.jsonl`);
  }

  append(record: TraceRecord): void {
    this.records.push(record);
    appendFileSync(this.filePath, JSON.stringify(record) + "\n", "utf-8");
  }

  updateLastUsage(usage: TraceRecord["reportedUsage"]): void {
    const last = this.records[this.records.length - 1];
    if (!last || !usage) return;
    last.reportedUsage = usage;
    this.rewrite();
  }

  finalizeOutcome(outcome: NonNullable<TraceRecord["taskOutcome"]>): void {
    for (const r of this.records) {
      r.taskOutcome = outcome;
    }
    this.rewrite();
  }

  recent(n = 5): TraceRecord[] {
    return this.records.slice(-n);
  }

  all(): TraceRecord[] {
    return [...this.records];
  }

  private rewrite(): void {
    const content = this.records.map((r) => JSON.stringify(r)).join("\n") + (this.records.length ? "\n" : "");
    writeFileSync(this.filePath, content, "utf-8");
  }

  static readFile(path: string): TraceRecord[] {
    if (!existsSync(path)) return [];
    return readFileSync(path, "utf-8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as TraceRecord);
  }
}
