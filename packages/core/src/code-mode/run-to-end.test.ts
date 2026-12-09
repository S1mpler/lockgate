import { describe, expect, it } from "vitest";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import type { Plan } from "../plan/plan.js";
import { defaultRules } from "../policy/default-rules.js";
import { createRegistry } from "../registry/registry.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { codeMode } from "./code-mode.js";
import { runToEnd } from "./run-to-end.js";

const SCRIPT = `
  const results = [];
  for (const id of ["a", "b"]) {
    try {
      results.push(await codemode.crm.archive({ id }));
    } catch (error) {
      results.push("refused: " + error.message);
    }
  }
  return results;
`;

async function crm() {
  const archive: ToolDescriptor = {
    name: "crm.archive",
    description: "",
    input: { type: "object" },
    effects: "write",
    effectsSource: "declared",
    invoke: async (input) => `archived ${(input as { id: string }).id}`,
  };
  return codeMode({
    registry: await createRegistry([archive]),
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: defaultRules(),
  });
}

describe("runToEnd", () => {
  it("asks about each call that needs approval and returns the finished run", async () => {
    const run = await runToEnd(await crm(), { code: SCRIPT }, (pending) =>
      (pending.input as { id: string }).id === "a"
        ? { kind: "allow" }
        : { kind: "deny", reason: "Not b." },
    );

    expect(run).toMatchObject({
      status: "completed",
      value: ["archived a", expect.stringMatching(/^refused: .*Not b\.$/)],
    });
  });

  it("denies every such call when the host has nobody to ask", async () => {
    const run = await runToEnd(await crm(), { code: SCRIPT });

    expect(run).toMatchObject({
      status: "completed",
      value: [expect.stringContaining("nobody to ask"), expect.stringContaining("nobody to ask")],
    });
  });
});

describe("runToEnd with approvePlan", () => {
  async function crmWithAccounts(accountsPerRead: string[][]) {
    const archived: string[] = [];
    const reads = [...accountsPerRead];
    const tools: ToolDescriptor[] = [
      {
        name: "crm.overdue",
        description: "",
        input: { type: "object" },
        effects: "read",
        effectsSource: "declared",
        invoke: async () => reads.shift() ?? [],
      },
      {
        name: "crm.archive",
        description: "",
        input: { type: "object" },
        effects: "write",
        effectsSource: "declared",
        invoke: async (input) => {
          const { id } = input as { id: string };
          archived.push(id);
          return `archived ${id}`;
        },
      },
    ];
    const code = codeMode({
      registry: await createRegistry(tools.map((tool) => ({ ...tool, direct: true }))),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: defaultRules(),
    });
    return { code, archived };
  }

  const ARCHIVE_OVERDUE = `
    const results = [];
    for (const id of await codemode.crm.overdue({})) {
      try {
        results.push(await codemode.crm.archive({ id }));
      } catch (error) {
        results.push("refused: " + error.message);
      }
    }
    return results;
  `;

  it("asks once about the whole plan and makes its changes without asking about each", async () => {
    const { code, archived } = await crmWithAccounts([
      ["a", "b"],
      ["a", "b"],
    ]);
    const plans: Plan[] = [];
    const calls: string[] = [];

    const run = await runToEnd(
      code,
      { code: ARCHIVE_OVERDUE },
      {
        approvePlan: (plan) => {
          plans.push(plan);
          return { kind: "allow" };
        },
        approve: (pending) => {
          calls.push(pending.tool);
          return { kind: "deny", reason: "Not asked." };
        },
      },
    );

    expect(run).toMatchObject({ status: "completed", value: ["archived a", "archived b"] });
    expect(plans.map((plan) => plan.changes.map((change) => change.input))).toEqual([
      [{ id: "a" }, { id: "b" }],
    ]);
    expect(calls).toEqual([]);
    expect(archived).toEqual(["a", "b"]);
  });

  it("makes no change when the plan is denied, and tells the model why", async () => {
    const { code, archived } = await crmWithAccounts([["a", "b"]]);

    const run = await runToEnd(
      code,
      { code: ARCHIVE_OVERDUE },
      { approvePlan: () => ({ kind: "deny", reason: "Not this week." }) },
    );

    expect(run).toMatchObject({
      status: "failed",
      error: { message: "The person did not approve the plan: Not this week." },
    });
    expect(archived).toEqual([]);
  });

  it("asks about a change the plan did not show, when the data changed after the dry run", async () => {
    const { code, archived } = await crmWithAccounts([["a"], ["a", "c"]]);
    const asked: unknown[] = [];

    const run = await runToEnd(
      code,
      { code: ARCHIVE_OVERDUE },
      {
        approvePlan: () => ({ kind: "allow" }),
        approve: (pending) => {
          asked.push(pending.input);
          return { kind: "deny", reason: "Not shown in the plan." };
        },
      },
    );

    expect(asked).toEqual([{ id: "c" }]);
    expect(run).toMatchObject({
      status: "completed",
      value: ["archived a", expect.stringContaining("Not shown in the plan.")],
    });
    expect(archived).toEqual(["a"]);
  });

  it("does not ask about a plan with nothing to approve, or about a direct call", async () => {
    const { code } = await crmWithAccounts([[], [], []]);
    let planAsked = 0;
    const approvePlan = () => {
      planAsked++;
      return { kind: "allow" } as const;
    };

    await runToEnd(code, { code: ARCHIVE_OVERDUE }, { approvePlan });
    const archive = code.direct.find((tool) => tool.tool === "crm.archive");
    if (archive === undefined) throw new Error("crm.archive is not a direct tool.");
    const direct = await runToEnd(
      archive,
      { id: "z" },
      { approvePlan, approve: () => ({ kind: "allow" }) },
    );

    expect(planAsked).toBe(0);
    expect(direct).toMatchObject({ status: "completed", value: "archived z" });
  });

  it("answers a plan only once", async () => {
    const { code, archived } = await crmWithAccounts([["a"], ["a"], ["a"]]);
    const dryRun = await code.plan({ code: ARCHIVE_OVERDUE });
    if (dryRun.status !== "planned") throw new Error("The dry run failed.");

    await code.applyPlan(dryRun.journal, { kind: "allow" });
    const again = await code.applyPlan(dryRun.journal, { kind: "allow" });

    expect(again).toMatchObject({
      status: "failed",
      error: { message: expect.stringContaining("already answered") },
    });
    expect(archived).toEqual(["a"]);
  });
});
