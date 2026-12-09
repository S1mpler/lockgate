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
  /**
   * What the tool would return, without making its change. A dry run calls it instead of
   * `invoke` for a tool that writes. Without it, a dry run gives the script `null`.
   */
  simulate?(input: unknown, ctx: CallContext): Promise<unknown>;
  /**
   * What the model reads of the output when it calls the tool directly: a summary, a count,
   * the first rows. The host still receives the whole output, for example to show it on screen.
   * It gets the output and the input as JSON, and must return the same for the same two:
   * an adapter may call it again in a later request. A script always gets the whole output.
   */
  forModel?(output: unknown, input: unknown): unknown;
  /**
   * Lets the model also call the tool directly, as a tool of its own next to the code tool.
   * The model then makes a single call directly and writes code for the rest. A direct call
   * passes the same rules and is recorded in the same journal.
   */
  direct?: boolean;
  /**
   * The name of a tool the model already has outside lockgate, with the same input. The prompt
   * then refers to that tool and does not repeat the description and the input type.
   */
  alsoKnownAs?: string;
  /**
   * Lets a script leave out a required property that may be `null`, and gives the tool `null`
   * for it. For schemas written for strict providers, where every property is required and
   * `null` means "not used". The journal and the rules see the input with the nulls filled in.
   */
  nullMeansUnused?: boolean;
}

/** The facts about a tool that say how the model meets it. */
export type ModelFacts = Pick<ToolDescriptor, "direct" | "alsoKnownAs" | "nullMeansUnused">;

/** The facts that are set, to spread into a descriptor. */
export function modelFactsOf(
  facts: {
    [Fact in keyof ModelFacts]?: ModelFacts[Fact] | undefined;
  },
): ModelFacts {
  return {
    ...(facts.direct !== undefined && { direct: facts.direct }),
    ...(facts.alsoKnownAs !== undefined && { alsoKnownAs: facts.alsoKnownAs }),
    ...(facts.nullMeansUnused !== undefined && { nullMeansUnused: facts.nullMeansUnused }),
  };
}

export interface ToolSource {
  name: string;
  load(): Promise<ToolDescriptor[]>;
  /** Releases what the source holds open, such as the connection to a server. `close` of a registry and of the code tool call it. */
  close?(): Promise<void>;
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
  /**
   * The same for this call every time it is made, also when a resumed run makes it again.
   * Pass it to an API that deduplicates writes, such as an `Idempotency-Key` header,
   * so a retried run does not make the same change twice.
   */
  idempotencyKey: string;
}
