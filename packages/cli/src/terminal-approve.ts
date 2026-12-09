import type { Answer, Approve, PendingCall } from "@forceps/lockgate-core";
import { nodeIo } from "./node-io.js";

export interface TerminalApproveOptions {
  /** Asks the yes-or-no question. Defaults to a prompt on the terminal of this process. */
  confirm?: (question: string) => Promise<boolean>;
}

/**
 * An `approve` for development: it asks the person at the terminal about each call the policy
 * sent to a human, one question at a time. Without a terminal to ask, the answer is no.
 * A deployed application asks its own user instead.
 */
export function terminalApprove(options: TerminalApproveOptions = {}): Approve {
  const confirm = options.confirm ?? nodeIo().confirm;
  let earlierQuestions: Promise<unknown> = Promise.resolve();

  return (pending) => {
    const answer = earlierQuestions.then(async () =>
      answerOf(await confirm(questionAbout(pending))),
    );
    earlierQuestions = answer.catch(() => undefined);
    return answer;
  };
}

function questionAbout(pending: PendingCall): string {
  return `${pending.prompt}\n  ${pending.tool}(${JSON.stringify(pending.input)}) [rule ${pending.rule}]`;
}

function answerOf(yes: boolean): Answer {
  return yes ? { kind: "allow" } : { kind: "deny", reason: "The person at the terminal said no." };
}
