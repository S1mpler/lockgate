import type { Policy } from "./policy.js";

export interface DefaultPolicyOptions {
  /** Names of destructive tools that may run after a human approves. */
  askBeforeDestructive?: string[];
}

/** Reads run, writes wait for a human, destructive tools are refused. */
export function defaultPolicy<HostContext = unknown>(
  options: DefaultPolicyOptions = {},
): Policy<HostContext> {
  const approvable = new Set(options.askBeforeDestructive ?? []);

  return [
    {
      name: "allow-read",
      decide: (call) => (call.effects === "read" ? { kind: "allow" } : undefined),
    },
    {
      name: "ask-before-write",
      decide: (call) =>
        call.effects === "write"
          ? { kind: "ask", prompt: `Allow ${call.tool} to make changes?` }
          : undefined,
    },
    {
      name: "ask-before-listed-destructive",
      decide: (call) =>
        call.effects === "destructive" && approvable.has(call.tool)
          ? { kind: "ask", prompt: `Allow ${call.tool}? It cannot be undone.` }
          : undefined,
    },
    {
      name: "deny-destructive",
      decide: (call) =>
        call.effects === "destructive"
          ? { kind: "deny", reason: `${call.tool} is destructive and the host has not allowed it.` }
          : undefined,
    },
  ];
}
