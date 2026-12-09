import {
  type Answer,
  codeMode,
  createRegistry,
  defaultRules,
  type SandboxLog,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { describe, expect, it } from "vitest";
import { fakeExecutor } from "./fake-executor.js";
import { runScript } from "./run-script.js";

describe("fakeExecutor", () => {
  it("says in its capabilities that it isolates nothing", () => {
    expect(fakeExecutor()).toMatchObject({ name: "fake", capabilities: { isolation: "none" } });
  });

  it("returns the script's value", async () => {
    const result = await runScript(fakeExecutor(), "return [1, 2].map((n) => n * 2);");

    expect(result).toEqual({ status: "completed", value: [2, 4] });
  });

  it("calls tools through the bridge", async () => {
    const result = await runScript(
      fakeExecutor(),
      `return await __lockgate_call__("math.double", { n: 21 });`,
      { bridge: async ({ input }) => ({ status: "ok", output: (input as { n: number }).n * 2 }) },
    );

    expect(result).toEqual({ status: "completed", value: 42 });
  });

  it("reports the line where a script failed", async () => {
    const result = await runScript(fakeExecutor(), "const a = 1;\nnull.missing;\nreturn a;");

    expect(result).toMatchObject({ status: "failed", error: { line: 2 } });
  });

  it("sends console output to the run's log, not to the test's console", async () => {
    const logged: SandboxLog[] = [];

    await runScript(fakeExecutor(), `console.log("total", { n: 2 }); console.warn("careful");`, {
      log: (entry) => logged.push(entry),
    });

    expect(logged).toEqual([
      { level: "log", message: `total {"n":2}` },
      { level: "warn", message: "careful" },
    ]);
  });

  it("fails a script that waits longer than the time limit", async () => {
    const result = await runScript(fakeExecutor(), "await new Promise(() => {});", {
      limits: { timeoutMs: 20 },
    });

    expect(result).toEqual({
      status: "failed",
      error: { message: "The script ran longer than 20 ms." },
    });
  });

  it("fails a run that the host cancels", async () => {
    const controller = new AbortController();
    const running = runScript(fakeExecutor(), "await new Promise(() => {});", {
      signal: controller.signal,
    });

    controller.abort();

    expect(await running).toEqual({
      status: "failed",
      error: { message: "The run was cancelled." },
    });
  });

  it("suspends for approval and resumes without repeating finished calls", async () => {
    const calls: string[] = [];
    const tool = (name: string, effects: ToolDescriptor["effects"]): ToolDescriptor => ({
      name,
      description: "",
      input: { type: "object" },
      effects,
      effectsSource: "declared",
      invoke: async () => {
        calls.push(name);
        return name;
      },
    });
    const code = codeMode({
      registry: await createRegistry([tool("crm.find", "read"), tool("crm.archive", "write")]),
      sandbox: { executor: fakeExecutor() },
      rules: defaultRules(),
    });

    const paused = await code.execute({
      code: "const found = await codemode.crm.find({});\nreturn [found, await codemode.crm.archive({})];",
    });
    if (paused.status !== "suspended")
      throw new Error(`Expected a suspended run: ${paused.status}`);
    const allow: Answer = { kind: "allow" };
    const finished = await code.resume(paused.journal, allow);

    expect(finished).toMatchObject({ status: "completed", value: ["crm.find", "crm.archive"] });
    expect(calls).toEqual(["crm.find", "crm.archive"]);
  });
});
