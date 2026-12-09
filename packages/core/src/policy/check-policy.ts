import type { Effects, EffectsSource } from "../descriptor/descriptor.js";
import type { Json } from "../json.js";
import { type Decision, decide, type Policy } from "./policy.js";

/** A tool call to ask a policy about, without running a script. */
export interface PolicyQuestion<HostContext = unknown> {
  tool: string;
  effects: Effects;
  /** Defaults to "declared". */
  effectsSource?: EffectsSource;
  /** Defaults to `{}`. */
  input?: Json;
  /** Labels of the data the run has read before the call. Defaults to none. */
  labelsSeen?: readonly string[];
  /** The host context the rules receive, as `execute` would pass it. */
  context?: HostContext;
}

/**
 * What the policy decides about one tool call, and which rule decided it.
 * Use it to test a policy without a sandbox or a model.
 */
export function checkPolicy<HostContext = unknown>(
  policy: Policy<HostContext>,
  question: PolicyQuestion<HostContext>,
): Promise<Decision> {
  const callId = "policy-check";
  return decide(
    policy,
    {
      callId,
      tool: question.tool,
      input: question.input ?? {},
      effects: question.effects,
      effectsSource: question.effectsSource ?? "declared",
      labelsSeen: [...(question.labelsSeen ?? [])].sort(),
    },
    {
      runId: "policy-check",
      callId,
      idempotencyKey: `policy-check/${callId}`,
      signal: new AbortController().signal,
      context: question.context as HostContext,
    },
  );
}
