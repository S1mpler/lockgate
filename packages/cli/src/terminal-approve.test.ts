import type { PendingCall } from "@forceps/lockgate-core";
import { describe, expect, it } from "vitest";
import { terminalApprove } from "./terminal-approve.js";

const pending = (id: string): PendingCall => ({
  callId: id,
  tool: "crm.rename",
  input: { id },
  effects: "write",
  effectsSource: "declared",
  labelsSeen: [],
  prompt: "Allow crm.rename to make changes?",
  rule: "ask-before-write",
});

describe("terminalApprove", () => {
  it("asks about the call with its input and rule, and allows on yes", async () => {
    const questions: string[] = [];
    const approve = terminalApprove({
      confirm: async (question) => {
        questions.push(question);
        return true;
      },
    });

    expect(await approve(pending("42"))).toEqual({ kind: "allow" });
    expect(questions).toEqual([
      'Allow crm.rename to make changes?\n  crm.rename({"id":"42"}) [rule ask-before-write]',
    ]);
  });

  it("denies with a reason the model can read on no", async () => {
    const approve = terminalApprove({ confirm: async () => false });

    expect(await approve(pending("42"))).toEqual({
      kind: "deny",
      reason: "The person at the terminal said no.",
    });
  });

  it("asks one question at a time when calls wait together", async () => {
    const steps: string[] = [];
    const approve = terminalApprove({
      confirm: async (question) => {
        const id = /"id":"(\w+)"/.exec(question)?.[1] ?? "?";
        steps.push(`asked ${id}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
        steps.push(`answered ${id}`);
        return true;
      },
    });

    await Promise.all([approve(pending("a")), approve(pending("b"))]);

    expect(steps).toEqual(["asked a", "answered a", "asked b", "answered b"]);
  });

  it("keeps asking after a question failed", async () => {
    let calls = 0;
    const approve = terminalApprove({
      confirm: async () => {
        calls += 1;
        if (calls === 1) throw new Error("the terminal closed");
        return true;
      },
    });

    await expect(approve(pending("a"))).rejects.toThrow("the terminal closed");
    expect(await approve(pending("b"))).toEqual({ kind: "allow" });
  });
});
