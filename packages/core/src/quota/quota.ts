import type { ToolCall } from "../bridge/protocol.js";
import type { CallContext } from "../descriptor/descriptor.js";
import { type ToolPattern, validateToolPattern } from "../policy/rules.js";

/**
 * A limit that holds across runs: at most `max` units per `windowMs` for each key.
 * The key says who shares the limit, such as the tenant or the user.
 * A quota is checked after the policy allows a call and before the tool runs.
 */
export interface Quota<HostContext = unknown> {
  /** Recorded with every charge. Unique among the quotas of one code tool. */
  name: string;
  /** Which tools the quota counts. Defaults to `"*"`. */
  tools?: ToolPattern;
  /**
   * Who shares the limit, read from the host context, for example `ctx.context.tenantId`.
   * Return nothing to leave the call out of this quota. Never enters the journal.
   */
  key(call: ToolCall, ctx: CallContext<HostContext>): string | undefined;
  /** Units allowed in one window. */
  max: number;
  /** Length of one window. Windows start at multiples of it since 1970. */
  windowMs: number;
  /** What one call costs. Defaults to 1. */
  units?: (call: ToolCall) => number;
}

/** What a quota asks the store to take. */
export interface QuotaChargeRequest {
  quota: string;
  key: string;
  units: number;
  max: number;
  windowMs: number;
}

/** What the store did. `used` counts the units in the window after the charge, or without it when refused. */
export type QuotaCharge =
  | { kind: "charged"; used: number; resetsAt: number }
  | { kind: "refused"; used: number; resetsAt: number };

/** Keeps the units each key used per window. */
export interface QuotaStore {
  /**
   * Adds `units` to the key's window unless that would pass `max`.
   * With several processes, back it with a shared store and make the check and the add
   * one atomic step, such as a Lua script in Redis or a conditional update in SQL.
   */
  charge(request: QuotaChargeRequest): QuotaCharge | Promise<QuotaCharge>;
}

/** Throws when quotas cannot work as written, so a mistake shows when the code tool is built. */
export function validateQuotas(quotas: readonly Quota<never>[]): void {
  const names = new Set<string>();
  for (const quota of quotas) {
    if (quota.name === "") throw new Error("A limit needs a name.");
    if (names.has(quota.name))
      throw new Error(
        `Two limits are named "${quota.name}". Give one of them a "name" of its own.`,
      );
    names.add(quota.name);
    if (!Number.isFinite(quota.max) || quota.max < 0) {
      throw new Error(`The limit "${quota.name}" needs a max of 0 or more.`);
    }
    if (!Number.isFinite(quota.windowMs) || quota.windowMs <= 0) {
      throw new Error(`The limit "${quota.name}" needs an "every" above 0.`);
    }
    if (quota.tools !== undefined) validateToolPattern(quota.tools);
  }
}
