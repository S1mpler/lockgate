import type { ToolCall } from "../bridge/protocol.js";
import type { ToolPattern } from "../policy/rules.js";
import { type Duration, millisecondsOf } from "../units.js";
import type { Quota } from "./quota.js";

export interface LimitOptions<HostContext = unknown> {
  /**
   * Who shares the limit, read from the host context: `(session) => session.tenantId`.
   * Return nothing to leave a call out of the limit. Never enters the journal.
   */
  per(context: HostContext, call: ToolCall): string | undefined;
  /** Units allowed in one window. */
  max: number;
  /** The length of one window, such as `"1h"`. Windows start at multiples of it since 1970. */
  every: Duration;
  /** Recorded with every charge. Defaults to `limit:` and the tools. Two limits on the same tools each need one. */
  name?: string;
  /** What one call costs. Defaults to 1. */
  units?: (call: ToolCall) => number;
}

/**
 * A rule that counts calls across runs: at most `max` per `every` for each key of `per`.
 * It is checked after the other rules allow a call and before the tool runs. A call past
 * the limit fails, and the script receives when the limit resets.
 */
export function limit<HostContext = unknown>(
  tools: ToolPattern,
  options: LimitOptions<HostContext>,
): Quota<HostContext> {
  return {
    name: options.name ?? `limit:${typeof tools === "string" ? tools : tools.join(",")}`,
    tools,
    key: (call, ctx) => options.per(ctx.context, call),
    max: options.max,
    windowMs: millisecondsOf(options.every, "every"),
    ...(options.units && { units: options.units }),
  };
}
