import { type Answer, type Approve, type ApprovePlan, describePlan } from "@forceps/lockgate-core";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";

const NOTHING_TO_FILL_IN = { type: "object" as const, properties: {} };

/**
 * Asks the person at the MCP client, through MCP elicitation, whether a tool call may run.
 * Anything but an explicit accept is a no, and so is a client that cannot ask.
 */
export function askClient(server: Server): Approve {
  return (pending) =>
    ask(
      server,
      `${pending.prompt}\n${pending.tool} (${pending.effects}) with this input:\n${JSON.stringify(pending.input, null, 2)}`,
      "this call",
    );
}

/** Asks the person at the MCP client about a whole plan, the same way. */
export function askClientAboutPlan(server: Server): ApprovePlan {
  return (plan) => ask(server, `${describePlan(plan)}\n\nAllow all of these changes?`, "this plan");
}

async function ask(server: Server, message: string, what: string): Promise<Answer> {
  try {
    const reply = await server.elicitInput({ message, requestedSchema: NOTHING_TO_FILL_IN });
    return reply.action === "accept"
      ? { kind: "allow" }
      : { kind: "deny", reason: `The user did not approve ${what}.` };
  } catch {
    return {
      kind: "deny",
      reason: `${capitalized(what)} needs approval, and the MCP client cannot ask its user.`,
    };
  }
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
