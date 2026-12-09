import type { Approve } from "@forceps/lockgate-core";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";

const NOTHING_TO_FILL_IN = { type: "object" as const, properties: {} };

/**
 * Asks the person at the MCP client, through MCP elicitation, whether a tool call may run.
 * Anything but an explicit accept is a no, and so is a client that cannot ask.
 */
export function askClient(server: Server): Approve {
  return async (pending) => {
    try {
      const reply = await server.elicitInput({
        message: `${pending.prompt}\n${pending.tool} (${pending.effects}) with this input:\n${JSON.stringify(pending.input, null, 2)}`,
        requestedSchema: NOTHING_TO_FILL_IN,
      });
      return reply.action === "accept"
        ? { kind: "allow" }
        : { kind: "deny", reason: "The user did not approve this call." };
    } catch {
      return {
        kind: "deny",
        reason: "This call needs approval, and the MCP client cannot ask its user.",
      };
    }
  };
}
