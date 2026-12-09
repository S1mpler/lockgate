import type { ToolCall } from "../bridge/protocol.js";
import type { CallContext } from "../descriptor/descriptor.js";
import type { Recorder } from "../journal/recorder.js";
import { matchesTool } from "../policy/rules.js";
import type { Quota, QuotaCharge, QuotaStore } from "./quota.js";

export interface QuotaCheck {
  quotas: readonly Quota[];
  store: QuotaStore;
  recorder: Recorder;
}

/**
 * Charges every quota that counts the call, in order, and records each charge.
 * Returns the message for the script when a quota refuses the call or cannot be checked.
 * Charges made before a refusal stay: the store has no way to take them back atomically.
 */
export async function chargeQuotas(
  check: QuotaCheck,
  call: ToolCall,
  ctx: CallContext,
): Promise<string | undefined> {
  for (const quota of check.quotas) {
    if (!matchesTool(quota.tools ?? "*", call.tool)) continue;
    const refusal = await chargeOne(check, quota, call, ctx);
    if (refusal !== undefined) return refusal;
  }
  return undefined;
}

async function chargeOne(
  { store, recorder }: QuotaCheck,
  quota: Quota,
  call: ToolCall,
  ctx: CallContext,
): Promise<string | undefined> {
  let taken: { units: number; charge: QuotaCharge } | undefined;
  try {
    taken = await take(store, quota, call, ctx);
  } catch (error) {
    return `The limit "${quota.name}" could not be checked, so ${call.tool} did not run: ${messageOf(error)}`;
  }
  if (taken === undefined) return undefined;

  const { units, charge } = taken;
  const resetsAt = new Date(charge.resetsAt).toISOString();
  const facts = {
    callId: call.callId,
    quota: quota.name,
    units,
    used: charge.used,
    max: quota.max,
    resetsAt,
  };
  if (charge.kind === "charged") {
    recorder.record({ type: "quota.charged", ...facts });
    return undefined;
  }
  recorder.record({ type: "quota.exceeded", ...facts });
  return `${call.tool} did not run: the limit "${quota.name}" allows ${quota.max} per ${durationOf(quota.windowMs)}, ${charge.used} are used and this call needs ${units}. It resets at ${resetsAt}. Do not call it again before then.`;
}

/** Nothing when the quota has no key for this call. */
async function take(
  store: QuotaStore,
  quota: Quota,
  call: ToolCall,
  ctx: CallContext,
): Promise<{ units: number; charge: QuotaCharge } | undefined> {
  const key = quota.key(call, ctx);
  if (key === undefined) return undefined;
  const units = unitsOf(quota, call);
  const charge = await store.charge({
    quota: quota.name,
    key,
    units,
    max: quota.max,
    windowMs: quota.windowMs,
  });
  return { units, charge };
}

function unitsOf(quota: Quota, call: ToolCall): number {
  const units = quota.units?.(call) ?? 1;
  if (!Number.isFinite(units) || units < 0) {
    throw new Error(`units must be a number of 0 or more, and it was ${units}.`);
  }
  return units;
}

const UNITS: readonly [string, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
  ["second", 1000],
];

function durationOf(ms: number): string {
  for (const [name, size] of UNITS) {
    if (ms % size === 0) {
      const count = ms / size;
      return count === 1 ? name : `${count} ${name}s`;
    }
  }
  return `${ms} ms`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
