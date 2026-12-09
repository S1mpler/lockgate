import type { ToolCall } from "../bridge/protocol.js";
import type { CallContext } from "../descriptor/descriptor.js";

export type Verdict =
  | { kind: "allow" }
  | { kind: "deny"; reason: string }
  | { kind: "ask"; prompt: string };

/** A human's reply to an "ask". */
export type Answer = Exclude<Verdict, { kind: "ask" }>;

export interface PolicyRule<HostContext = unknown> {
  /** Recorded with every decision the rule makes. */
  name: string;
  /** Returns nothing when the rule has no opinion on the call. */
  decide(
    call: ToolCall,
    ctx: CallContext<HostContext>,
  ): Verdict | undefined | Promise<Verdict | undefined>;
}

/** A verdict and the rule that gave it. */
export type Decision = Verdict & { rule: string };

/** The rules in order. `HostContext` types `ctx.context`, the value the host passes to each run. */
export type Policy<HostContext = unknown> = PolicyRule<HostContext>[];

export const NO_MATCHING_RULE = "no-matching-rule";
export const HOST_ANSWER = "host-answer";

/** The first rule with a verdict wins. No verdict, or a rule that throws, means deny. */
export async function decide<HostContext>(
  policy: Policy<HostContext>,
  call: ToolCall,
  ctx: CallContext<HostContext>,
): Promise<Decision> {
  for (const rule of policy) {
    const verdict = await verdictOrDenial(rule, call, ctx);
    if (verdict !== undefined) return { ...verdict, rule: rule.name };
  }
  return { kind: "deny", reason: "No policy rule allows this call.", rule: NO_MATCHING_RULE };
}

async function verdictOrDenial<HostContext>(
  rule: PolicyRule<HostContext>,
  call: ToolCall,
  ctx: CallContext<HostContext>,
): Promise<Verdict | undefined> {
  try {
    return await rule.decide(call, ctx);
  } catch (error) {
    return { kind: "deny", reason: `The rule failed: ${messageOf(error)}` };
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
