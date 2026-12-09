import type { JSONSchema } from "../json.js";

export type Effects = "read" | "write" | "destructive";

/** Who said what the tool's effect is: the host, the tool's server, or nobody. */
export type EffectsSource = "declared" | "hinted" | "assumed";

export interface ToolExample {
  input: unknown;
  output?: unknown;
}

/** One description for every tool, whatever its source. */
export interface ToolDescriptor {
  /** Dotted path the script calls it by: "billing.listInvoices" is `codemode.billing.listInvoices`. */
  name: string;
  description: string;
  input: JSONSchema;
  output?: JSONSchema;
  outputSource?: "declared" | "inferred";
  effects: Effects;
  effectsSource: EffectsSource;
  examples?: ToolExample[];
  /**
   * What the tool's output is, for data-flow rules: for example `"untrusted"` for text anyone
   * can write, or `"pii"`. Once a run has read output with a label, every later call in the run
   * carries it in `labelsSeen`, and rules with `after` can refuse or ask. See `allow`, `deny`, `ask`.
   */
  labels?: readonly string[];
  /** Runs in the host, never in the sandbox. */
  invoke(input: unknown, ctx: CallContext): Promise<unknown>;
}

export interface ToolSource {
  name: string;
  load(): Promise<ToolDescriptor[]>;
}

export interface TraceContext {
  traceparent: string;
  tracestate?: string;
}

export interface CallContext<HostContext = unknown> {
  runId: string;
  callId: string;
  signal: AbortSignal;
  /** What the host passed to `execute`: session, tenant, user. Never enters the sandbox or the journal. */
  context: HostContext;
  traceContext?: TraceContext;
}
