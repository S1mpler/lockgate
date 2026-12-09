import { describe, expect, it } from "vitest";
import { codeMode, type Rule } from "../code-mode/code-mode.js";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import { allow } from "../policy/rules.js";
import { createRegistry } from "../registry/registry.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { inMemoryQuotaStore } from "./in-memory-quota-store.js";
import { limit } from "./limit.js";
import { usageOf } from "./usage.js";

interface Session {
  tenantId: string;
}

const acme: Session = { tenantId: "acme" };
const globex: Session = { tenantId: "globex" };

function tool(name: string): ToolDescriptor {
  return {
    name,
    description: "",
    input: { type: "object" },
    effects: "read",
    effectsSource: "declared",
    invoke: async () => "ok",
  };
}

async function crm(...limits: Rule<Session>[]) {
  return codeMode<Session>({
    registry: await createRegistry([tool("crm.find"), tool("crm.export")]),
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: [allow("crm.*"), ...limits],
    store: { limits: inMemoryQuotaStore() },
  });
}

const call = (name: string, times: number) => `
  const results = [];
  for (let i = 0; i < ${times}; i++) {
    try { results.push(await codemode.crm.${name}({})); }
    catch (error) { results.push(error.message); }
  }
  return results;
`;

const perTenant = (session: Session) => session.tenantId;

describe("limit", () => {
  it("counts the calls the other rules allowed, across runs, for each key apart", async () => {
    const code = await crm(limit("crm.*", { per: perTenant, max: 2, every: "1h" }));

    await code.execute({ code: call("find", 2) }, { context: acme });
    const acmeAgain = await code.execute({ code: call("find", 1) }, { context: acme });
    const globexFirst = await code.execute({ code: call("find", 1) }, { context: globex });

    expect(acmeAgain).toMatchObject({
      value: [
        expect.stringMatching(
          /^crm\.find did not run: the limit "limit:crm\.\*" allows 2 per hour, 2 are used and this call needs 1\./,
        ),
      ],
    });
    expect(globexFirst).toMatchObject({ value: ["ok"] });
  });

  it("is named after its tools unless the host names it", async () => {
    const code = await crm(
      limit(["crm.find", "crm.export"], { per: perTenant, max: 5, every: "1h" }),
      limit("crm.export", { per: perTenant, max: 5, every: "1d", name: "exports" }),
    );

    const run = await code.execute({ code: call("export", 1) }, { context: acme });

    expect(usageOf(run.journal)).toEqual({ "limit:crm.find,crm.export": 1, exports: 1 });
  });

  it("needs a name when another limit counts the same tools", async () => {
    const hourly = limit<Session>("crm.*", { per: perTenant, max: 10, every: "1h" });
    const daily = limit<Session>("crm.*", { per: perTenant, max: 100, every: "1d" });

    await expect(crm(hourly, daily)).rejects.toThrow(
      'Two limits are named "limit:crm.*". Give one of them a "name" of its own.',
    );
  });

  it("takes the window as a text with a unit or as milliseconds", () => {
    const options = { per: perTenant, max: 1 };

    expect(limit("*", { ...options, every: "1h" }).windowMs).toBe(3_600_000);
    expect(limit("*", { ...options, every: 500 }).windowMs).toBe(500);
    expect(() => limit("*", { ...options, every: "hourly" as never })).toThrow(
      '"every" is "hourly". Give a number of milliseconds or a text such as "20s".',
    );
  });

  it("gives the call to per and to units, and leaves a call without a key out", async () => {
    const code = await crm(
      limit("crm.*", {
        per: (session, { tool }) => (tool === "crm.export" ? session.tenantId : undefined),
        max: 10,
        every: "1h",
        units: ({ tool }) => (tool === "crm.export" ? 4 : 1),
        name: "exports",
      }),
    );

    const run = await code.execute(
      { code: "return [await codemode.crm.find({}), await codemode.crm.export({})];" },
      { context: acme },
    );

    expect(run).toMatchObject({ value: ["ok", "ok"] });
    expect(usageOf(run.journal)).toEqual({ exports: 4 });
  });
});
