import { describe, expect, it } from "vitest";
import { defineTool } from "../descriptor/define-tool.js";
import { defaultRules } from "../policy/default-rules.js";
import { allow } from "../policy/rules.js";
import { createRegistry } from "../registry/registry.js";
import { objectSchema } from "../test-support/schema.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { type CodeModeOptions, type CodeResult, codeMode } from "./code-mode.js";

const TABLE = {
  type: "object",
  properties: { rows: { type: "array", items: { type: "number" } } },
  required: ["rows"],
};

const listAmounts = defineTool({
  name: "billing.listAmounts",
  description: "Lists amounts.",
  effects: "read",
  input: objectSchema(),
  invoke: () => [7_000, 1_200],
});

async function withTable(overrides: Partial<CodeModeOptions> = {}) {
  return codeMode({
    registry: await createRegistry([listAmounts]),
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: defaultRules(),
    show: {
      table: {
        description: "A table of numbers.",
        schema: objectSchema<{ rows: number[] }>(TABLE),
      },
    },
    ...overrides,
  });
}

function completed(result: CodeResult): Extract<CodeResult, { status: "completed" }> {
  if (result.status !== "completed") throw new Error(JSON.stringify(result, null, 2));
  return result;
}

describe("artifacts", () => {
  it("gives the host what the script showed, apart from what the model reads", async () => {
    const code = await withTable();

    const run = completed(
      await code.execute({
        code: `const rows = await codemode.billing.listAmounts();
               return await codemode.show.table({ rows });`,
      }),
    );

    expect(run.artifacts).toEqual([{ name: "table", value: { rows: [7_000, 1_200] } }]);
    expect(run.value).toBe('Shown to the user as "table".');
  });

  it("does not count what was shown against the limit on what a script returns", async () => {
    const code = await withTable({
      sandbox: { executor: unsafeInProcessExecutor(), maxOutput: 40 },
    });

    const run = completed(
      await code.execute({
        code: `await codemode.show.table({ rows: Array.from({ length: 500 }, (_, i) => i) });
               return "shown";`,
      }),
    );

    expect(run.artifacts[0]?.value).toHaveProperty("rows.length", 500);
  });

  it("describes show to the model, in the prompt and in the typings", async () => {
    const code = await withTable();

    expect(code.description).toContain("`codemode.show` puts a result in front of the user");
    expect(code.typings).toContain(`  show: {
    /**
     * A table of numbers.
     * The user sees it as it is. You get back only a note that it was shown.
     */
    table(input: {
      rows: number[];
    }): Promise<string>;
  };`);
  });

  it("shows them in search mode too, and does not count them as tools", async () => {
    const code = await withTable({ prompt: { discovery: "search" } });

    expect(code.typings).toContain("table(input: {");
    expect(code.description).toContain("The API has 1 tools.");
  });

  it("says nothing about show without artifacts, and returns none", async () => {
    const code = await withTable({ show: {} });

    const run = completed(await code.execute({ code: "return 1;" }));

    expect(code.description).not.toContain("show");
    expect(run.artifacts).toEqual([]);
  });

  it("records each one in the journal as a call the policy decided", async () => {
    const code = await withTable();

    const run = completed(
      await code.execute({ code: "await codemode.show.table({ rows: [1] });" }),
    );

    expect(run.journal.events.map((event) => event.type)).toEqual([
      "run.started",
      "tool.requested",
      "policy.decided",
      "tool.completed",
      "run.completed",
    ]);
  });

  it("shows nothing when the policy does not allow it", async () => {
    const code = await withTable({ rules: [allow("billing.*")] });

    const run = completed(
      await code.execute({
        code: `try { await codemode.show.table({ rows: [1] }); } catch (error) { return error.message; }`,
      }),
    );

    expect(run.value).toContain("Denied by policy");
    expect(run.artifacts).toEqual([]);
  });

  it("refuses a value the artifact's schema does not accept", async () => {
    const code = await withTable();

    const run = await code.execute({ code: `await codemode.show.table("not a table");` });

    expect(run).toMatchObject({
      status: "failed",
      error: { message: "Invalid input: Expected an object." },
    });
  });

  it("keeps what was shown before a pause when the run resumes", async () => {
    const sendReminder = defineTool({
      name: "billing.sendReminder",
      description: "Sends a reminder.",
      effects: "write",
      input: objectSchema(),
      invoke: () => "sent",
    });
    const code = await withTable({ registry: await createRegistry([sendReminder]) });
    const paused = await code.execute({
      code: `await codemode.show.table({ rows: [1] });
             await codemode.billing.sendReminder();
             await codemode.show.table({ rows: [2] });`,
    });
    if (paused.status !== "suspended") throw new Error(paused.status);

    const run = completed(await code.resume(paused.journal, { kind: "allow" }));

    expect(run.artifacts.map((artifact) => artifact.value)).toEqual([{ rows: [1] }, { rows: [2] }]);
  });

  it("refuses a host tool that takes the name show", async () => {
    const clash = defineTool({
      name: "show.invoice",
      description: "Shows an invoice.",
      effects: "read",
      input: objectSchema(),
      invoke: () => null,
    });
    const code = await withTable({ registry: await createRegistry([clash]) });

    expect(() => code.typings).toThrow(
      'The tool "show.invoice" uses the name show, which "show" needs. Rename the tool.',
    );
  });
});
