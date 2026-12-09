import type {
  Approve,
  ApprovePlan,
  CodeTool,
  FinishedRun,
  Plan,
  ToolCall,
} from "@forceps/lockgate-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { crmHost } from "./crm-host.js";

/** The options every adapter takes from the host. The suite passes them to your adapter unchanged. */
export interface AdapterHostOptions {
  approve?: Approve;
  approvePlan?: ApprovePlan;
  context?: () => unknown;
  onRun?: (run: FinishedRun) => void;
}

/** What the model receives for one call to the code tool, in a form all frameworks share. */
export type ModelReceives = { kind: "value"; value: unknown } | { kind: "error"; message: string };

/** Your adapter, driven the way its framework drives it. */
export interface AdapterUnderTest {
  /** The tool description the framework shows the model. */
  description: string;
  /** The input schema the framework shows the model. */
  inputSchema: unknown;
  /**
   * Sends one script through the adapter, as a model's tool call, and reports what the model receives.
   * It may reject when `signal` aborts, if the framework does.
   */
  call(script: string, options?: { signal?: AbortSignal }): Promise<ModelReceives>;
  /**
   * The names of the tools your adapter gives the framework for the code tool
   * together with its direct tools, the code tool first.
   */
  toolNames: string[];
  /** Sends one call of the model to one of those tools, by name, and reports what the model receives. */
  callTool(name: string, input: unknown): Promise<ModelReceives>;
  /** Releases what `connect` opened: a client, a server. */
  close?(): void | Promise<void>;
}

export type ConnectAdapter = (
  code: CodeTool,
  options: AdapterHostOptions,
) => AdapterUnderTest | Promise<AdapterUnderTest>;

const ARCHIVE_OR_EXPLAIN = `
  const found = await codemode.crm.find({});
  try {
    return [found, await codemode.crm.archive({ id: "acme" })];
  } catch (error) {
    return "not archived: " + error.message;
  }
`;

/**
 * The tests every adapter must pass before lockgate calls it an adapter.
 * Call it inside a test file and tell it how to drive your adapter:
 * `describeAdapterConformance((code, options) => ({ ... }))`.
 */
export function describeAdapterConformance(connect: ConnectAdapter): void {
  const opened: AdapterUnderTest[] = [];

  afterEach(async () => {
    await Promise.all(opened.splice(0).map((adapter) => adapter.close?.()));
  });

  async function adapterFor(options: AdapterHostOptions = {}, onInvoke?: (tool: string) => void) {
    const host = await crmHost(onInvoke);
    const adapter = await connect(host.code, options);
    opened.push(adapter);
    return { ...host, adapter };
  }

  describe("what the model is shown", () => {
    it("is lockgate's prompt and input schema, unchanged", async () => {
      const { adapter, code } = await adapterFor();

      expect(adapter.description).toBe(code.description);
      expect(adapter.inputSchema).toEqual(code.inputSchema);
    });
  });

  describe("a completed run", () => {
    it("gives the model the script's value", async () => {
      const { adapter } = await adapterFor();

      const received = await adapter.call(
        `return { found: await codemode.crm.find({}), rows: [1, 2], nothing: null };`,
      );

      expect(received).toEqual({
        kind: "value",
        value: { found: "crm.find done", rows: [1, 2], nothing: null },
      });
    });
  });

  describe("a failed run", () => {
    it("gives the model an error with the message, the line and the code around it", async () => {
      const { adapter } = await adapterFor();

      const received = await adapter.call("const a = 1;\nreturn missing + a;");

      expect(received.kind).toBe("error");
      expect(received).toMatchObject({
        message: expect.stringContaining("missing is not defined"),
      });
      expect(received).toMatchObject({
        message: expect.stringContaining("> 2 | return missing + a;"),
      });
    });
  });

  describe("a tool call that needs a person", () => {
    it("asks the host's approve about that call, and runs it once when allowed", async () => {
      const asked: Pick<ToolCall, "tool" | "input">[] = [];
      const { adapter, invoked } = await adapterFor({
        approve: ({ tool, input }) => {
          asked.push({ tool, input });
          return { kind: "allow" };
        },
      });

      const received = await adapter.call(ARCHIVE_OR_EXPLAIN);

      expect(asked).toEqual([{ tool: "crm.archive", input: { id: "acme" } }]);
      expect(received).toEqual({ kind: "value", value: ["crm.find done", "crm.archive done"] });
      expect(invoked).toEqual(["crm.find", "crm.archive"]);
    });

    it("asks the host's approvePlan once about the whole plan, then runs it without approve", async () => {
      const plans: Plan[] = [];
      const { adapter, invoked } = await adapterFor({
        approvePlan: (plan) => {
          plans.push(plan);
          return { kind: "allow" };
        },
        approve: () => ({
          kind: "deny",
          reason: "approve was asked although the plan was approved.",
        }),
      });

      const received = await adapter.call(ARCHIVE_OR_EXPLAIN);

      expect(
        plans.map(({ changes }) => changes.map(({ tool, input }) => ({ tool, input }))),
      ).toEqual([[{ tool: "crm.archive", input: { id: "acme" } }]]);
      expect(received).toEqual({ kind: "value", value: ["crm.find done", "crm.archive done"] });
      expect(invoked).toEqual(["crm.find", "crm.find", "crm.archive"]);
    });

    it("gives the model the host's reason when approvePlan denies, and runs no write", async () => {
      const { adapter, invoked } = await adapterFor({
        approvePlan: () => ({ kind: "deny", reason: "Not this plan." }),
      });

      const received = await adapter.call(ARCHIVE_OR_EXPLAIN);

      expect(received).toEqual({
        kind: "error",
        message: expect.stringContaining("Not this plan."),
      });
      expect(invoked).toEqual(["crm.find"]);
    });

    it("gives the script the host's reason when approve denies, and does not run the tool", async () => {
      const { adapter, invoked } = await adapterFor({
        approve: () => ({ kind: "deny", reason: "Not today." }),
      });

      const received = await adapter.call(ARCHIVE_OR_EXPLAIN);

      expect(received).toMatchObject({
        kind: "value",
        value: expect.stringMatching(/^not archived: .*Not today\./),
      });
      expect(invoked).toEqual(["crm.find"]);
    });

    it("denies the call when the host gave no approve", async () => {
      const { adapter, invoked } = await adapterFor();

      const received = await adapter.call(ARCHIVE_OR_EXPLAIN);

      expect(received).toMatchObject({
        kind: "value",
        value: expect.stringMatching(/^not archived: /),
      });
      expect(invoked).toEqual(["crm.find"]);
    });
  });

  describe("the tools the model may call directly", () => {
    it("are offered next to the code tool, by the names the model calls them", async () => {
      const { adapter } = await adapterFor();

      expect(adapter.toolNames).toEqual(["code", "crm_find", "crm_archive"]);
    });

    it("give the model the tool's result, and the host its run", async () => {
      const runs: FinishedRun[] = [];
      const { adapter, invoked, contexts } = await adapterFor({
        context: () => ({ userId: "user_7" }),
        onRun: (run) => runs.push(run),
      });

      const received = await adapter.callTool("crm_find", { id: "acme" });

      expect(received).toEqual({ kind: "value", value: "crm.find done" });
      expect(invoked).toEqual(["crm.find"]);
      expect(contexts).toEqual([{ userId: "user_7" }]);
      expect(runs.map((run) => run.status)).toEqual(["completed"]);
    });

    it("ask the host's approve like a call in a script, and run once when allowed", async () => {
      const asked: Pick<ToolCall, "tool" | "input">[] = [];
      const { adapter, invoked } = await adapterFor({
        approve: ({ tool, input }) => {
          asked.push({ tool, input });
          return { kind: "allow" };
        },
      });

      const received = await adapter.callTool("crm_archive", { id: "acme" });

      expect(asked).toEqual([{ tool: "crm.archive", input: { id: "acme" } }]);
      expect(received).toEqual({ kind: "value", value: "crm.archive done" });
      expect(invoked).toEqual(["crm.archive"]);
    });

    it("are denied when they need a person and the host gave no approve", async () => {
      const { adapter, invoked } = await adapterFor();

      const received = await adapter.callTool("crm_archive", { id: "acme" });

      expect(received).toMatchObject({
        kind: "error",
        message: expect.stringContaining("nobody to ask"),
      });
      expect(invoked).toEqual([]);
    });
  });

  describe("the host's side of a run", () => {
    it("passes the host context to the tools", async () => {
      const { adapter, contexts } = await adapterFor({ context: () => ({ userId: "user_7" }) });

      await adapter.call("return await codemode.crm.find({});");

      expect(contexts).toEqual([{ userId: "user_7" }]);
    });

    it("hands every finished run to onRun, with its journal", async () => {
      const runs: FinishedRun[] = [];
      const { adapter } = await adapterFor({ onRun: (run) => runs.push(run) });

      await adapter.call("return 1;");
      await adapter.call("throw new Error('no invoices');");

      expect(runs.map((run) => run.status)).toEqual(["completed", "failed"]);
      expect(runs.map((run) => run.journal.events.at(0)?.type)).toEqual([
        "run.started",
        "run.started",
      ]);
    });

    it("stops the run when the framework aborts the call", async () => {
      const runs: FinishedRun[] = [];
      const controller = new AbortController();
      const { adapter } = await adapterFor({ onRun: (run) => runs.push(run) }, () =>
        controller.abort(),
      );

      const call = adapter.call("await codemode.crm.find({});\nawait new Promise(() => {});", {
        signal: controller.signal,
      });
      await call.catch(() => undefined);

      await vi.waitFor(() => expect(runs.map((run) => run.status)).toEqual(["failed"]));
    });
  });
}
