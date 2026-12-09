import type { Diagnostic } from "../compiler/compiler.js";
import type { ExecutorCapabilities } from "../executor/executor.js";
import type { Json } from "../json.js";
import type { PlannedChange } from "../plan/plan.js";
import type { Answer, Decision } from "../policy/policy.js";

/** Why a run failed, pointing back into the code the model wrote. */
export interface RunError {
  message: string;
  /** 1-based line in the code. */
  line?: number;
  /** A few lines of the code around `line`. */
  codeExcerpt?: string;
}

/** One quota's count for one call. The key the quota counted by stays out: it comes from the host context. */
export interface QuotaFacts {
  callId: string;
  quota: string;
  units: number;
  /** Units used in the window: with this call when charged, without it when exceeded. */
  used: number;
  max: number;
  /** When the window ends, as an ISO time. */
  resetsAt: string;
}

export type RunEventBody =
  | { type: "run.started"; code: string; executor: string; capabilities: ExecutorCapabilities }
  | { type: "run.resumed"; callId: string; answer: Answer }
  | { type: "compile.rejected"; diagnostics: Diagnostic[] }
  | { type: "tool.requested"; callId: string; tool: string; input: Json }
  | { type: "policy.decided"; callId: string; decision: Decision }
  | ({ type: "quota.charged" } & QuotaFacts)
  | ({ type: "quota.exceeded" } & QuotaFacts)
  | { type: "tool.completed"; callId: string; output: Json; durationMs: number }
  | { type: "tool.failed"; callId: string; message: string; durationMs: number }
  | { type: "tool.simulated"; callId: string; output: Json }
  | { type: "sandbox.log"; level: "log" | "warn" | "error"; message: string }
  | { type: "run.suspended"; callId: string }
  | { type: "run.completed"; value: Json }
  | { type: "run.planned"; value: Json; changes: PlannedChange[] }
  | { type: "plan.applied"; planRunId: string; changes: number }
  | { type: "run.failed"; error: RunError };

export type RunEvent = RunEventBody & { runId: string; seq: number; at: string };

export const JOURNAL_FORMAT_VERSION = 1;

/** The one record of a run: its trace, its audit log and what a resume replays. */
export interface Journal {
  formatVersion: typeof JOURNAL_FORMAT_VERSION;
  runId: string;
  events: RunEvent[];
}
