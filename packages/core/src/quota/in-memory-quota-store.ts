import type { QuotaCharge, QuotaChargeRequest, QuotaStore } from "./quota.js";

interface Window {
  startsAt: number;
  used: number;
}

/**
 * Counts units in this process's memory, one window per quota and key.
 * It keeps one small entry per key and forgets a window once the next one starts.
 */
export function inMemoryQuotaStore(now: () => number = Date.now): QuotaStore {
  const windows = new Map<string, Window>();

  return {
    charge({ quota, key, units, max, windowMs }: QuotaChargeRequest): QuotaCharge {
      const startsAt = Math.floor(now() / windowMs) * windowMs;
      const resetsAt = startsAt + windowMs;
      const id = JSON.stringify([quota, key]);
      const current = windows.get(id);
      const used = current?.startsAt === startsAt ? current.used : 0;

      if (used + units > max) return { kind: "refused", used, resetsAt };
      windows.set(id, { startsAt, used: used + units });
      return { kind: "charged", used: used + units, resetsAt };
    },
  };
}

/** Shared by every code tool in this process, because hosts often build a code tool per request. */
export const PROCESS_QUOTA_STORE = inMemoryQuotaStore();
