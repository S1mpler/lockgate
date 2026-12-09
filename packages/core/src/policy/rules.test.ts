import { describe, expect, it } from "vitest";
import { checkPolicy } from "./check-policy.js";
import { defaultPolicy } from "./default-policy.js";
import type { Policy } from "./policy.js";
import { allow, ask, deny } from "./rules.js";

interface Session {
  isAdmin: boolean;
}

const admin: Session = { isAdmin: true };
const guest: Session = { isAdmin: false };

describe("allow, deny and ask", () => {
  const policy: Policy<Session> = [
    deny("billing.*", {
      when: (_call, ctx) => !ctx.context.isAdmin,
      reason: "Only admins can use billing tools.",
    }),
    allow("orders.refund"),
    ask(["crm.update", "crm.merge"], { prompt: (call) => `Change ${call.tool}?` }),
    ...defaultPolicy<Session>(),
  ];

  it("matches a namespace at any depth", async () => {
    await expect(
      checkPolicy(policy, { tool: "billing.invoices.list", effects: "read", context: guest }),
    ).resolves.toEqual({
      kind: "deny",
      reason: "Only admins can use billing tools.",
      rule: "deny billing.*",
    });
  });

  it("has no opinion when its condition is false", async () => {
    await expect(
      checkPolicy(policy, { tool: "billing.invoices.list", effects: "read", context: admin }),
    ).resolves.toEqual({ kind: "allow", rule: "allow-read" });
  });

  it("matches a full name exactly", async () => {
    await expect(
      checkPolicy(policy, { tool: "orders.refund", effects: "destructive" }),
    ).resolves.toEqual({ kind: "allow", rule: "allow orders.refund" });
    await expect(
      checkPolicy(policy, { tool: "orders.refundAll", effects: "destructive" }),
    ).resolves.toMatchObject({ kind: "deny", rule: "deny-destructive" });
  });

  it("asks with the given prompt and names the rule by all its patterns", async () => {
    await expect(checkPolicy(policy, { tool: "crm.merge", effects: "write" })).resolves.toEqual({
      kind: "ask",
      prompt: "Change crm.merge?",
      rule: "ask crm.update, crm.merge",
    });
  });

  it("matches every tool with *", async () => {
    await expect(
      checkPolicy([deny("*", { name: "lockdown" })], { tool: "anything", effects: "read" }),
    ).resolves.toEqual({
      kind: "deny",
      reason: "The policy does not allow anything.",
      rule: "lockdown",
    });
  });

  it("refuses a pattern it cannot read", () => {
    expect(() => allow("billing*")).toThrow(/"billing\*" is not valid/);
    expect(() => allow("*.list")).toThrow(/"\*\.list" is not valid/);
    expect(() => allow([])).toThrow(/at least one tool pattern/);
  });
});

describe("checkPolicy", () => {
  it("denies a call no rule answers, like a run would", async () => {
    await expect(checkPolicy([], { tool: "crm.find", effects: "read" })).resolves.toMatchObject({
      kind: "deny",
      rule: "no-matching-rule",
    });
  });
});

describe("rules with after", () => {
  const policy: Policy = [
    deny("email.send", { after: "untrusted" }),
    ask("crm.*", { after: ["untrusted", "pii"] }),
    allow("*"),
  ];

  it("has no opinion before the run has read data with the label", async () => {
    await expect(
      checkPolicy(policy, { tool: "email.send", effects: "write", labelsSeen: ["internal"] }),
    ).resolves.toEqual({ kind: "allow", rule: "allow *" });
  });

  it("refuses once the run has read data with the label, and says why", async () => {
    await expect(
      checkPolicy(policy, { tool: "email.send", effects: "write", labelsSeen: ["untrusted"] }),
    ).resolves.toEqual({
      kind: "deny",
      reason:
        'The policy does not allow email.send after the run has read "untrusted" data. Return what you found instead, and let the user decide.',
      rule: "deny email.send after untrusted",
    });
  });

  it("answers when any one of its labels was read, and names the ones that were", async () => {
    await expect(
      checkPolicy(policy, { tool: "crm.update", effects: "write", labelsSeen: ["pii"] }),
    ).resolves.toEqual({
      kind: "ask",
      prompt: 'Allow crm.update? The run has read "pii" data, which may have shaped this call.',
      rule: "ask crm.* after untrusted, pii",
    });
  });

  it("needs both its labels and its condition", async () => {
    const onlyForGuests: Policy<Session> = [
      deny("email.send", { after: "untrusted", when: (_call, ctx) => !ctx.context.isAdmin }),
      allow("*"),
    ];
    const question = { tool: "email.send", effects: "write", labelsSeen: ["untrusted"] } as const;

    await expect(checkPolicy(onlyForGuests, { ...question, context: admin })).resolves.toEqual({
      kind: "allow",
      rule: "allow *",
    });
    await expect(
      checkPolicy(onlyForGuests, { ...question, context: guest }),
    ).resolves.toMatchObject({ kind: "deny" });
  });

  it("refuses an empty list of labels", () => {
    expect(() => deny("email.send", { after: [] })).toThrow(/at least one label/);
    expect(() => deny("email.send", { after: " " })).toThrow(/is empty/);
  });
});
