import { describe, expect, it } from "vitest";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import { defaultRules } from "../policy/default-rules.js";
import { createRegistry } from "../registry/registry.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { codeMode } from "./code-mode.js";
import {
  type CallStep,
  resumeCall,
  scriptOf,
  startCall,
  type WaitingCall,
} from "./waiting-call.js";

const SCRIPT = `
  const found = await codemode.crm.find({});
  const first = await codemode.crm.archive({ id: "a" });
  const second = await codemode.crm.archive({ id: "b" });
  return [found, first, second];
`;

/** A fresh code tool, as a new process would build it, and the list of tools it really ran. */
async function crmInANewProcess() {
  const invoked: string[] = [];
  const tool = (name: string, effects: ToolDescriptor["effects"]): ToolDescriptor => ({
    name,
    description: "",
    input: { type: "object" },
    effects,
    effectsSource: "declared",
    invoke: async (input) => {
      const label = `${name} ${(input as { id?: string }).id ?? ""}`.trim();
      invoked.push(label);
      return label;
    },
  });
  const code = codeMode({
    registry: await createRegistry([tool("crm.find", "read"), tool("crm.archive", "write")]),
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: defaultRules(),
  });
  return { code, invoked };
}

function waitingIn(step: CallStep): WaitingCall {
  if (step.status !== "waiting") throw new Error(`Expected a waiting call, got ${step.status}.`);
  return step.waiting;
}

const storedAndLoaded = (waiting: WaitingCall): WaitingCall => JSON.parse(JSON.stringify(waiting));

describe("a call that waits for a human across requests", () => {
  it("stops at the first tool call that needs an answer and says which one", async () => {
    const { code, invoked } = await crmInANewProcess();

    const waiting = waitingIn(await startCall(code, "call_7", { code: SCRIPT }));

    expect(waiting.callId).toBe("call_7");
    expect(waiting.pending).toMatchObject({
      tool: "crm.archive",
      input: { id: "a" },
      effects: "write",
    });
    expect(scriptOf(waiting)).toBe(SCRIPT);
    expect(invoked).toEqual(["crm.find"]);
  });

  it("finishes at once when nothing needs an answer", async () => {
    const { code } = await crmInANewProcess();

    const step = await startCall(code, "call_7", { code: "return await codemode.crm.find({});" });

    expect(step).toMatchObject({ status: "done", run: { status: "completed", value: "crm.find" } });
  });

  it("resumes from storage in another process, one answer per request, without repeating tools", async () => {
    const first = await crmInANewProcess();
    const afterStart = storedAndLoaded(
      waitingIn(await startCall(first.code, "call_7", { code: SCRIPT })),
    );

    const second = await crmInANewProcess();
    const afterFirstAnswer = storedAndLoaded(
      waitingIn(await resumeCall(second.code, afterStart, { kind: "allow" })),
    );

    const third = await crmInANewProcess();
    const done = await resumeCall(third.code, afterFirstAnswer, { kind: "allow" });

    expect(afterFirstAnswer).toMatchObject({ callId: "call_7", pending: { input: { id: "b" } } });
    expect(done).toMatchObject({
      status: "done",
      run: { status: "completed", value: ["crm.find", "crm.archive a", "crm.archive b"] },
    });
    expect([first.invoked, second.invoked, third.invoked]).toEqual([
      ["crm.find"],
      ["crm.archive a"],
      ["crm.archive b"],
    ]);
  });

  it("gives the script an error for a denied call and carries on", async () => {
    const { code, invoked } = await crmInANewProcess();
    const script = `
      try { await codemode.crm.archive({ id: "a" }); } catch (error) { return "refused: " + error.message; }
    `;

    const waiting = waitingIn(await startCall(code, "call_7", { code: script }));
    const done = await resumeCall(code, waiting, { kind: "deny", reason: "Not this one." });

    expect(done).toMatchObject({
      status: "done",
      run: { value: expect.stringMatching(/^refused: .*Not this one\.$/) },
    });
    expect(invoked).toEqual([]);
  });
});
