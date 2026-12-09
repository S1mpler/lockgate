import { describe, expect, it } from "vitest";
import type { Effects } from "../descriptor/descriptor.js";
import { checkPolicy } from "./check-policy.js";
import { defaultPolicy } from "./default-policy.js";
import type { Policy } from "./policy.js";
import { requireScopes } from "./scopes.js";

interface Token {
  scopes: string[];
}

const policy: Policy<Token> = [
  requireScopes(
    {
      tools: { "billing.*": "billing", "billing.refund": ["billing", "refunds"] },
      effects: { read: "api:read", write: "api:write" },
    },
    { granted: (ctx) => ctx.context.scopes },
  ),
  ...defaultPolicy<Token>(),
];

const check = (tool: string, effects: Effects, scopes: string[]) =>
  checkPolicy(policy, { tool, effects, context: { scopes } });

describe("requireScopes", () => {
  it("leaves the call to the next rules when the caller holds every scope", async () => {
    expect(await check("crm.find", "read", ["api:read"])).toMatchObject({
      kind: "allow",
      rule: "allow-read",
    });
    expect(await check("crm.update", "write", ["api:write"])).toMatchObject({
      kind: "ask",
      rule: "ask-before-write",
    });
  });

  it("needs the scopes of every requirement that matches, and names the missing ones", async () => {
    expect(await check("billing.refund", "write", ["api:write", "billing"])).toEqual({
      kind: "deny",
      rule: "require-scopes",
      reason: 'billing.refund needs the scope "refunds", which the caller does not have.',
    });
    expect(await check("billing.list", "read", [])).toMatchObject({
      kind: "deny",
      reason:
        'billing.list needs the scopes "billing", "api:read", which the caller does not have.',
    });
  });

  it("refuses a call that no requirement covers", async () => {
    expect(await check("crm.purge", "destructive", ["api:read", "api:write"])).toMatchObject({
      kind: "deny",
      reason: expect.stringContaining("No scope is required for crm.purge"),
    });
  });

  it("treats a caller without scopes as holding none", async () => {
    const rule = requireScopes({ tools: { "*": "api" } }, { granted: () => undefined });

    expect(await checkPolicy([rule], { tool: "crm.find", effects: "read" })).toMatchObject({
      kind: "deny",
    });
  });

  it("refuses an invalid tool pattern when the policy is built", () => {
    expect(() => requireScopes({ tools: { "bill*": "x" } }, { granted: () => [] })).toThrow(
      'The tool pattern "bill*" is not valid.',
    );
  });
});
