import { BRIDGE_FUNCTION_NAME } from "@forceps/lockgate-core";

/** Host functions the setup script reads once and then removes from the global object. */
export const HOST_CALL = "__lockgate_host_call__";
export const HOST_LOG = "__lockgate_host_log__";

export interface GuestSetup {
  startedAt: number;
  randomSeed: number;
}

/**
 * JavaScript that runs inside the sandbox before the program.
 * It builds the bridge function, the console, a frozen clock and a seeded `Math.random`.
 */
export function guestSetupScript({ startedAt, randomSeed }: GuestSetup): string {
  return `(() => {
  const hostCall = globalThis.${HOST_CALL};
  const hostLog = globalThis.${HOST_LOG};
  delete globalThis.${HOST_CALL};
  delete globalThis.${HOST_LOG};

  globalThis.${BRIDGE_FUNCTION_NAME} = (tool, input) =>
    hostCall(String(tool), JSON.stringify(input) ?? "null").then(JSON.parse, (message) => {
      throw new Error(message);
    });

  const describe = (value) => {
    if (typeof value === "string") return value;
    if (value instanceof Error) return value.name + ": " + value.message;
    try { return JSON.stringify(value) ?? String(value); } catch { return String(value); }
  };
  const logAt = (level) => (...values) => hostLog(level, values.map(describe).join(" "));
  globalThis.console = {
    log: logAt("log"), info: logAt("log"), debug: logAt("log"),
    warn: logAt("warn"), error: logAt("error"),
  };

  const RealDate = Date;
  globalThis.Date = class Date extends RealDate {
    constructor(...parts) {
      if (parts.length === 0) super(${startedAt}); else super(...parts);
    }
    static now() { return ${startedAt}; }
  };

  let state = ${randomSeed};
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
})();`;
}

/** A 32-bit FNV-1a hash: the same run id always gives the same seed. */
export function seedFrom(runId: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < runId.length; index++) {
    hash = Math.imul(hash ^ runId.charCodeAt(index), 0x01000193);
  }
  return hash >>> 0;
}
