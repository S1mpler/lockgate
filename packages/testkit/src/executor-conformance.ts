import {
  BRIDGE_FUNCTION_NAME,
  type Executor,
  type RunResult,
  type SandboxLog,
} from "@forceps/lockgate-core";
import { describe, expect, it } from "vitest";
import { runScript } from "./run-script.js";

const HOST_GLOBALS = [
  "process",
  "require",
  "module",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "Deno",
  "Bun",
  "importScripts",
  "setTimeout",
];

/**
 * The tests every executor must pass before lockgate calls it a sandbox.
 * Call it inside a test file: `describeExecutorConformance(() => myExecutor())`.
 */
export function describeExecutorConformance(createExecutor: () => Executor): void {
  const run = (script: string, options?: Parameters<typeof runScript>[2]) =>
    runScript(createExecutor(), script, options);

  describe("running a script", () => {
    it("returns the script's value as JSON", async () => {
      const result = await run(`return { total: 3, rows: ["a", "b"], missing: undefined };`);

      expect(result).toEqual({ status: "completed", value: { total: 3, rows: ["a", "b"] } });
    });

    it("returns null when the script returns nothing", async () => {
      expect(await run("const unused = 1;")).toEqual({ status: "completed", value: null });
    });

    it("fails with the message and line of an uncaught error", async () => {
      const result = await run(`const a = 1;\nconst b = undefined;\nreturn b.amount;`);

      expect(result).toMatchObject({ status: "failed", error: { line: 3 } });
    });

    it("fails with the script's own error message", async () => {
      const result = await run(`throw new Error("no invoices found");`);

      expect(result).toMatchObject({ status: "failed", error: { message: "no invoices found" } });
    });

    it("fails on code that does not parse", async () => {
      const result = await run("const a = ;");

      expect(result.status).toBe("failed");
    });

    it("fails on a value that JSON cannot hold", async () => {
      const result = await run("const loop = {}; loop.self = loop; return loop;");

      expect(result.status).toBe("failed");
    });
  });

  describe("calling tools", () => {
    it("sends the call over the bridge and returns the output", async () => {
      const result = await run(`return await ${BRIDGE_FUNCTION_NAME}("math.double", { n: 21 });`, {
        bridge: async ({ tool, input }) => ({
          status: "ok",
          output: { tool, doubled: (input as { n: number }).n * 2 },
        }),
      });

      expect(result).toEqual({
        status: "completed",
        value: { tool: "math.double", doubled: 42 },
      });
    });

    it("runs calls in parallel", async () => {
      let waiting = 0;
      let mostWaitingAtOnce = 0;
      const result = await run(
        `return await Promise.all([1, 2, 3].map((n) => ${BRIDGE_FUNCTION_NAME}("echo", n)));`,
        {
          bridge: async ({ input }) => {
            mostWaitingAtOnce = Math.max(mostWaitingAtOnce, ++waiting);
            await new Promise((resolve) => setTimeout(resolve, 10));
            waiting--;
            return { status: "ok", output: input };
          },
        },
      );

      expect(result).toEqual({ status: "completed", value: [1, 2, 3] });
      expect(mostWaitingAtOnce).toBe(3);
    });

    it("throws an Error the script can catch when a call fails", async () => {
      const result = await run(
        `try { await ${BRIDGE_FUNCTION_NAME}("crm.get", {}); }
         catch (error) { return [error instanceof Error, error.message]; }`,
        { bridge: async () => ({ status: "error", message: "customer not found" }) },
      );

      expect(result).toEqual({ status: "completed", value: [true, "customer not found"] });
    });

    it("stops the script when the bridge suspends, and runs nothing after it", async () => {
      const calls: string[] = [];
      const result = await run(
        `await ${BRIDGE_FUNCTION_NAME}("first", {});
         await ${BRIDGE_FUNCTION_NAME}("second", {});
         return "finished";`,
        {
          bridge: async ({ tool }) => {
            calls.push(tool);
            return { status: "suspend" };
          },
        },
      );
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(result).toEqual({ status: "suspended" });
      expect(calls).toEqual(["first"]);
    });

    it("sends only JSON across the bridge", async () => {
      let received: unknown;
      await run(`await ${BRIDGE_FUNCTION_NAME}("save", { when: new Date(0), skip: () => 1 });`, {
        bridge: async ({ input }) => {
          received = input;
          return { status: "ok", output: null };
        },
      });

      expect(received).toEqual({ when: "1970-01-01T00:00:00.000Z" });
    });
  });

  describe("isolation", () => {
    it("has no host globals", async () => {
      const result = await run(
        `return ${JSON.stringify(HOST_GLOBALS)}.filter((name) => typeof globalThis[name] !== "undefined");`,
      );

      expect(result).toEqual({ status: "completed", value: [] });
    });

    it("cannot reach the host through the Function constructor", async () => {
      const result = await run(
        `const outer = Function("return this")();
         return [typeof outer.process, typeof outer.require];`,
      );

      expect(result).toEqual({ status: "completed", value: ["undefined", "undefined"] });
    });

    it("cannot import modules", async () => {
      const result = await run(
        `try { await import("node:fs"); return "imported"; } catch { return "blocked"; }`,
      );

      expect(result).toEqual({ status: "completed", value: "blocked" });
    });

    it("shares nothing between runs", async () => {
      const executor = createExecutor();
      await runScript(
        executor,
        `globalThis.leak = "from the first run"; Object.prototype.leak = 1;`,
      );

      const second = await runScript(executor, "return [typeof globalThis.leak, typeof {}.leak];");

      expect(second).toEqual({ status: "completed", value: ["undefined", "undefined"] });
    });
  });

  describe("limits", () => {
    const withinASecond = async (running: Promise<RunResult>): Promise<RunResult> => {
      const startedAt = performance.now();
      const result = await running;
      expect(performance.now() - startedAt).toBeLessThan(1_000);
      return result;
    };

    it("stops a loop that never ends", async () => {
      const result = await withinASecond(run("while (true) {}", { limits: { timeoutMs: 100 } }));

      expect(result.status).toBe("failed");
    });

    it("stops a regular expression that never ends", async () => {
      const result = await withinASecond(
        run(`return /^(a+)+$/.test("a".repeat(40) + "b");`, { limits: { timeoutMs: 100 } }),
      );

      expect(result.status).toBe("failed");
    });

    it("stops waiting for a tool call that never answers", async () => {
      const result = await withinASecond(
        run(`await ${BRIDGE_FUNCTION_NAME}("slow", {});`, {
          limits: { timeoutMs: 100 },
          bridge: () => new Promise(() => {}),
        }),
      );

      expect(result.status).toBe("failed");
    });

    it("stops a script that takes too much memory", async () => {
      const result = await run(
        `const hoard = []; while (true) hoard.push(new Array(100_000).fill("x"));`,
        { limits: { memoryMb: 16 } },
      );

      expect(result.status).toBe("failed");
    });

    it("survives recursion that never ends", async () => {
      const result = await run("const dive = (n) => dive(n + 1) + 1; return dive(0);");

      expect(result.status).toBe("failed");
    });

    it("survives data nested too deeply", async () => {
      const result = await run(
        `let nest = []; for (let i = 0; i < 200_000; i++) nest = [nest];
         return JSON.stringify(nest).length;`,
      );

      expect(result.status).toBe("failed");
    });

    it("keeps working after a run that hit a limit", async () => {
      const executor = createExecutor();
      await runScript(executor, "const dive = (n) => dive(n + 1) + 1; return dive(0);");
      await runScript(executor, "while (true) {}", { limits: { timeoutMs: 50 } });

      expect(await runScript(executor, "return 42;")).toEqual({ status: "completed", value: 42 });
    });

    it("stops when the host aborts", async () => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 50);

      const result = await withinASecond(
        run(`await ${BRIDGE_FUNCTION_NAME}("slow", {});`, {
          signal: controller.signal,
          bridge: () => new Promise(() => {}),
        }),
      );

      expect(result.status).toBe("failed");
    });
  });

  describe("repeatability", () => {
    const READ_CLOCK_AND_DICE =
      "return [Date.now(), new Date().getTime(), Math.random(), Math.random()];";

    it("freezes the clock at the run's start time", async () => {
      const startedAt = Date.UTC(2026, 11, 9);

      const result = await run("return [Date.now(), new Date().toISOString()];", { startedAt });

      expect(result).toEqual({
        status: "completed",
        value: [startedAt, "2026-12-09T00:00:00.000Z"],
      });
    });

    it("still builds dates from explicit values", async () => {
      const result = await run("return new Date(0).toISOString();");

      expect(result).toEqual({ status: "completed", value: "1970-01-01T00:00:00.000Z" });
    });

    it("gives the same clock and random numbers to the same run", async () => {
      const first = await run(READ_CLOCK_AND_DICE, { runId: "run-a" });
      const again = await run(READ_CLOCK_AND_DICE, { runId: "run-a" });

      expect(again).toEqual(first);
    });

    it("gives different random numbers to different runs", async () => {
      const one = await run("return Math.random();", { runId: "run-a" });
      const other = await run("return Math.random();", { runId: "run-b" });

      expect(other).not.toEqual(one);
    });
  });

  describe("console", () => {
    it("forwards console output to the host", async () => {
      const logs: SandboxLog[] = [];

      await run(`console.log("checked", 3, { ok: true }); console.error("failed");`, {
        log: (entry) => logs.push(entry),
      });

      expect(logs).toEqual([
        { level: "log", message: 'checked 3 {"ok":true}' },
        { level: "error", message: "failed" },
      ]);
    });
  });
}
