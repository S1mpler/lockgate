import { describe, expect, it } from "vitest";
import { codeMode, type Rule } from "../code-mode/code-mode.js";
import type { Effects, ToolDescriptor } from "../descriptor/descriptor.js";
import type { Journal } from "../journal/events.js";
import { defaultRules } from "../policy/default-rules.js";
import { allow, deny } from "../policy/rules.js";
import { createRegistry } from "../registry/registry.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { inMemoryQuotaStore } from "./in-memory-quota-store.js";
import type { Quota, QuotaStore } from "./quota.js";
import { usageOf } from "./usage.js";

interface Session {
  tenantId: string | undefined;
}

const acme: Session = { tenantId: "acme" };
const globex: Session = { tenantId: "globex" };
const HOUR = 3_600_000;

function tool(name: string, effects: Effects, calls: string[]): ToolDescriptor {
  return {
    name,
    description: "",
    input: { type: "object" },
    effects,
    effectsSource: "declared",
    invoke: async () => {
      calls.push(name);
      return "ok";
    },
  };
}

const perTenant = (max: number, extra: Partial<Quota<Session>> = {}): Quota<Session> => ({
  name: "tenant-calls",
  key: (_call, ctx) => ctx.context.tenantId,
  max,
  windowMs: HOUR,
  ...extra,
});

async function setup(options: {
  quotas: Quota<Session>[];
  rules?: Rule<Session>[];
  store?: QuotaStore;
}) {
  const calls: string[] = [];
  const registry = await createRegistry([
    tool("crm.find", "read", calls),
    tool("crm.update", "write", calls),
    tool("admin.wipe", "destructive", calls),
  ]);
  const code = codeMode<Session>({
    registry,
    sandbox: { executor: unsafeInProcessExecutor() },
    rules: [...(options.rules ?? [allow("crm.*"), ...defaultRules<Session>()]), ...options.quotas],
    store: { limits: options.store ?? inMemoryQuotaStore() },
  });
  return { code, calls };
}

const callFind = (times: number) => `
  const results = [];
  for (let i = 0; i < ${times}; i++) {
    try { results.push(await codemode.crm.find({})); }
    catch (error) { results.push(error.message); }
  }
  return results;
`;

function eventTypes(journal: Journal): string[] {
  return journal.events.map((event) => event.type);
}

describe("quotas", () => {
  it("refuses calls past the limit, before the tool runs, and says when it resets", async () => {
    const { code, calls } = await setup({ quotas: [perTenant(2)] });

    const result = await code.execute({ code: callFind(3) }, { context: acme });

    expect(calls).toEqual(["crm.find", "crm.find"]);
    expect(result).toMatchObject({
      status: "completed",
      value: [
        "ok",
        "ok",
        expect.stringMatching(
          /^crm\.find did not run: the limit "tenant-calls" allows 2 per hour, 2 are used and this call needs 1\. It resets at \d{4}-.*Z\./,
        ),
      ],
    });
    expect(eventTypes(result.journal)).toContain("quota.exceeded");
    expect(result.journal.events.at(-2)).toMatchObject({ type: "tool.failed" });
  });

  it("counts across runs and keeps tenants apart", async () => {
    const { code } = await setup({ quotas: [perTenant(2)] });

    await code.execute({ code: callFind(2) }, { context: acme });
    const acmeAgain = await code.execute({ code: callFind(1) }, { context: acme });
    const globexFirst = await code.execute({ code: callFind(1) }, { context: globex });

    expect(acmeAgain).toMatchObject({ value: [expect.stringContaining("did not run")] });
    expect(globexFirst).toMatchObject({ value: ["ok"] });
  });

  it("charges the reads of a dry run and not its simulated writes", async () => {
    const { code, calls } = await setup({ quotas: [perTenant(1)] });

    const result = await code.plan(
      { code: `await codemode.crm.update({});\n${callFind(2)}` },
      { context: acme },
    );

    expect(result.status).toBe("planned");
    if (result.status !== "planned") return;
    expect(calls).toEqual(["crm.find"]);
    expect(result.value).toEqual(["ok", expect.stringContaining("tenant-calls")]);
    expect(eventTypes(result.journal).filter((type) => type.startsWith("quota."))).toEqual([
      "quota.charged",
      "quota.exceeded",
    ]);
  });

  it("does not charge calls the policy denies", async () => {
    const { code } = await setup({
      quotas: [perTenant(1)],
      rules: [deny("crm.update"), allow("crm.*")],
    });

    const result = await code.execute(
      {
        code: `
          try { await codemode.crm.update({}); } catch {}
          return await codemode.crm.find({});
        `,
      },
      { context: acme },
    );

    expect(result).toMatchObject({ status: "completed", value: "ok" });
    expect(usageOf(result.journal)).toEqual({ "tenant-calls": 1 });
  });

  it("leaves a call out when the quota has no key for it", async () => {
    const { code } = await setup({ quotas: [perTenant(0)] });

    const result = await code.execute({ code: callFind(2) }, { context: { tenantId: undefined } });

    expect(result).toMatchObject({ value: ["ok", "ok"] });
    expect(eventTypes(result.journal)).not.toContain("quota.charged");
  });

  it("counts only the matching tools, with the units each call costs", async () => {
    const { code } = await setup({
      quotas: [perTenant(10, { tools: "crm.update", units: () => 4 })],
    });

    const result = await code.execute(
      {
        code: `
          const out = [await codemode.crm.find({})];
          for (let i = 0; i < 3; i++) {
            try { out.push(await codemode.crm.update({})); }
            catch (error) { out.push("refused"); }
          }
          return out;
        `,
      },
      { context: acme },
    );

    expect(result).toMatchObject({ value: ["ok", "ok", "ok", "refused"] });
    expect(usageOf(result.journal)).toEqual({ "tenant-calls": 8 });
  });

  it("fails closed when the store breaks", async () => {
    const broken: QuotaStore = {
      charge: () => {
        throw new Error("redis is down");
      },
    };
    const { code, calls } = await setup({ quotas: [perTenant(5)], store: broken });

    const result = await code.execute({ code: callFind(1) }, { context: acme });

    expect(calls).toEqual([]);
    expect(result).toMatchObject({
      value: [
        'The limit "tenant-calls" could not be checked, so crm.find did not run: redis is down',
      ],
    });
  });

  it("charges an approved call once, when it runs after the resume", async () => {
    const { code, calls } = await setup({
      quotas: [perTenant(5)],
      rules: [allow("crm.find"), ...defaultRules<Session>()],
    });
    const script = `
      await codemode.crm.find({});
      await codemode.crm.update({});
      return await codemode.crm.find({});
    `;

    const paused = await code.execute({ code: script }, { context: acme });
    expect(paused.status).toBe("suspended");
    expect(usageOf(paused.journal)).toEqual({ "tenant-calls": 1 });

    const resumed = await code.resume(paused.journal, { kind: "allow" }, { context: acme });

    expect(resumed).toMatchObject({ status: "completed", value: "ok" });
    expect(calls).toEqual(["crm.find", "crm.update", "crm.find"]);
    expect(usageOf(resumed.journal)).toEqual({ "tenant-calls": 3 });
  });

  it("refuses quotas that cannot work when the code tool is built", async () => {
    await expect(setup({ quotas: [perTenant(1), perTenant(2)] })).rejects.toThrow(
      'Two limits are named "tenant-calls". Give one of them a "name" of its own.',
    );
    await expect(setup({ quotas: [perTenant(1, { windowMs: 0 })] })).rejects.toThrow(
      'needs an "every" above 0',
    );
    await expect(setup({ quotas: [perTenant(1, { tools: "crm*" })] })).rejects.toThrow(
      "is not valid",
    );
  });
});

describe("inMemoryQuotaStore", () => {
  it("starts a new count when the window ends", () => {
    let now = 10 * HOUR + 5;
    const store = inMemoryQuotaStore(() => now);
    const request = { quota: "q", key: "acme", units: 1, max: 1, windowMs: HOUR };

    expect(store.charge(request)).toEqual({ kind: "charged", used: 1, resetsAt: 11 * HOUR });
    expect(store.charge(request)).toEqual({ kind: "refused", used: 1, resetsAt: 11 * HOUR });
    now = 11 * HOUR;
    expect(store.charge(request)).toEqual({ kind: "charged", used: 1, resetsAt: 12 * HOUR });
  });
});
