import { describe, expect, it } from "vitest";
import { codeMode } from "../code-mode/code-mode.js";
import { runToEnd } from "../code-mode/run-to-end.js";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import { defaultRules } from "../policy/default-rules.js";
import { createRegistry } from "../registry/registry.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { consoleReporter } from "./console-reporter.js";

function tool(
  name: string,
  effects: ToolDescriptor["effects"],
  invoke: ToolDescriptor["invoke"],
): ToolDescriptor {
  return {
    name,
    description: "",
    input: { type: "object" },
    effects,
    effectsSource: "declared",
    invoke,
  };
}

async function reported() {
  const lines: string[] = [];
  const code = codeMode({
    registry: await createRegistry([
      tool("crm.listCustomers", "read", async () => ["acme", "globex"]),
      tool("crm.export", "read", async () => "x".repeat(500)),
      tool("crm.sync", "read", async () => {
        throw new Error("CRM is offline");
      }),
      tool("crm.archive", "write", async () => "archived"),
    ]),
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: defaultRules(),
    watch: consoleReporter({ write: (line) => lines.push(line) }),
  });
  /** The lines without the run id and without durations, which change between runs. */
  const text = () =>
    lines.map((line) =>
      line.replace(/^\[lockgate [0-9a-f]{8}\] /, "").replace(/in \d+ ms/, "in N ms"),
    );
  return { code, lines, text };
}

describe("consoleReporter", () => {
  it("prints a run step by step, naming the tool on every line about a call", async () => {
    const { code, lines, text } = await reported();

    await code.execute({
      code: `const customers = await codemode.crm.listCustomers({ tier: "all" });\nreturn customers.length;`,
    });

    expect(text()).toEqual([
      "run started on unsafe-in-process (isolation: none)",
      `  call crm.listCustomers({"tier":"all"})`,
      "    policy: allow [allow-read]",
      `  done crm.listCustomers in N ms: ["acme","globex"]`,
      "run completed: 2",
    ]);
    expect(lines[0]).toMatch(/^\[lockgate [0-9a-f]{8}\] run started/);
  });

  it("shortens long values", async () => {
    const { code, text } = await reported();

    await code.execute({ code: "await codemode.crm.export({}); return null;" });

    expect(text()[3]).toMatch(/^ {2}done crm\.export in N ms: "x{119}… \(502 characters\)$/);
  });

  it("prints a failed tool and a failed run", async () => {
    const { code, text } = await reported();

    await code.execute({ code: "return await codemode.crm.sync({});" });

    expect(text()).toContain("  FAILED crm.sync in N ms: CRM is offline");
    expect(text().at(-1)).toMatch(/^run FAILED: .*CRM is offline/);
  });

  it("prints a pause for approval and the answer", async () => {
    const { code, text } = await reported();

    const paused = await code.execute({ code: "return await codemode.crm.archive({});" });
    if (paused.status !== "suspended")
      throw new Error(`Expected a suspended run: ${paused.status}`);
    await code.resume(paused.journal, { kind: "deny", reason: "Not today." });

    expect(text()).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^ {4}policy: ask \(.+\) \[/),
        "run suspended: crm.archive waits for an answer",
        "run resumed: crm.archive deny (Not today.)",
      ]),
    );
  });

  it("tells the developer to pass approve when the policy asked and nobody could answer", async () => {
    const { code, text } = await reported();

    await runToEnd(code, { code: "return await codemode.crm.archive({});" });

    expect(text()).toEqual(
      expect.arrayContaining([
        "run resumed: crm.archive deny (This call needs a human's approval, and this application has nobody to ask.)",
        `    hint: the policy asked a person, and the adapter has no "approve" function. Pass "approve", or answer in a later request with the adapter's start and resume.`,
      ]),
    );
  });

  it("tells the developer to add a rule when no rule of the policy matched", async () => {
    const lines: string[] = [];
    const code = codeMode({
      registry: await createRegistry([tool("crm.find", "read", async () => "found")]),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: [],
      watch: consoleReporter({ write: (line) => lines.push(line) }),
    });

    await code.execute({ code: "return await codemode.crm.find({});" });

    expect(lines.map((line) => line.slice(line.indexOf("] ") + 2))).toEqual(
      expect.arrayContaining([
        "    policy: deny (No policy rule allows this call.) [no-matching-rule]",
        "    hint: no rule of the policy matched this call, and lockgate denies what no rule allows. Add a rule for it, or end the policy with ...defaultRules().",
      ]),
    );
  });

  it("gives no hint about a denial that a person or a rule chose", async () => {
    const { code, text } = await reported();

    await runToEnd(code, { code: "return await codemode.crm.archive({});" }, () => ({
      kind: "deny",
      reason: "Not today.",
    }));

    expect(text().filter((line) => line.includes("hint:"))).toEqual([]);
  });

  it("prints why the compiler rejected the code, one problem per line", async () => {
    const lines: string[] = [];
    const code = codeMode({
      registry: await createRegistry([]),
      sandbox: { executor: unsafeInProcessExecutor() },
      rules: defaultRules(),
      compiler: {
        language: "typescript",
        compile: async () => ({
          status: "rejected",
          diagnostics: [{ line: 2, message: "Cannot find name 'fetch'." }, { message: "Bad." }],
        }),
      },
      watch: consoleReporter({ write: (line) => lines.push(line) }),
    });

    await code.execute({ code: "return 1;" });

    expect(lines.map((line) => line.slice(line.indexOf("] ") + 2)).slice(1, 4)).toEqual([
      "code rejected by the compiler",
      "  line 2: Cannot find name 'fetch'.",
      "  Bad.",
    ]);
  });
});
