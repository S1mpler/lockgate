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
  | {
      type: "run.started";
      code: string;
      executor: string;
      capabilities: ExecutorCapabilities;
      /** Labels of data the model saw before the run, as the host gave them. */
      labels?: string[];
    }
  | { type: "run.resumed"; callId: string; answer: Answer }
  | { type: "compile.rejected"; diagnostics: Diagnostic[] }
  | { type: "tool.requested"; callId: string; tool: string; input: Json }
  | { type: "policy.decided"; callId: string; decision: Decision }
  | ({ type: "quota.charged" } & QuotaFacts)
  | ({ type: "quota.exceeded" } & QuotaFacts)
  | { type: "tool.completed"; callId: string; output: Json; durationMs: number; labels?: string[] }
  | { type: "tool.failed"; callId: string; message: string; durationMs: number; labels?: string[] }
  | { type: "tool.simulated"; callId: string; output: Json; labels?: string[] }
  | { type: "sandbox.log"; level: "log" | "warn" | "error"; message: string }
  | { type: "run.suspended"; callId: string }
  | {
      type: "run.completed";
      value: Json;
      /** What the model read in place of `value`, when a tool called directly has a `forModel`. */
      modelValue?: Json;
    }
  | { type: "run.planned"; value: Json; changes: PlannedChange[] }
  | { type: "plan.applied"; planRunId: string; changes: number }
  | { type: "run.failed"; error: RunError };

export type RunEvent = RunEventBody & { runId: string; seq: number; at: string };

/** Version 2 added `labels` to `run.started`, `tool.completed` and `tool.failed`. */
export const JOURNAL_FORMAT_VERSION = 2;

/**
 * The versions this release reads. Version 1 is version 2 without labels,
 * so a version 1 journal reads as a run that saw no labeled data, which is what it recorded.
 */
export type JournalFormatVersion = 1 | 2;

export function isReadableJournalVersion(version: unknown): version is JournalFormatVersion {
  return version === 1 || version === 2;
}

/** The one record of a run: its trace, its audit log and what a resume replays. */
export interface Journal {
  formatVersion: JournalFormatVersion;
  runId: string;
  events: RunEvent[];
}
