import type { TerminalApproveOptions } from "@forceps/lockgate-cli";
import type { Approve } from "@forceps/lockgate-core";

/**
 * An `approve` for development: it asks the person at the terminal about each call the policy
 * sent to a human, one question at a time. Without a terminal to ask, the answer is no.
 * A deployed application asks its own user instead.
 *
 * The code that talks to the terminal loads with the first question, so an application
 * that imports this package and never asks at a terminal does not load it.
 */
export function terminalApprove(options: TerminalApproveOptions = {}): Approve {
  let atTheTerminal: Promise<Approve> | undefined;
  return async (pending) => {
    atTheTerminal ??= import("@forceps/lockgate-cli").then((cli) => cli.terminalApprove(options));
    return (await atTheTerminal)(pending);
  };
}
