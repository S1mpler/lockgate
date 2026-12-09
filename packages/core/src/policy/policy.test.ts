import { describe, expect, it } from "vitest";
import type { ToolCall } from "../bridge/protocol.js";
import type { CallContext, Effects } from "../descriptor/descriptor.js";
import { defaultPolicy } from "./default-policy.js";
import { decide } from "./policy.js";

const ctx: CallContext = {
  runId: "run",
  callId: "call-1",
  idempotencyKey: "run/call-1",
  signal: new AbortController().signal,
  context: undefined,
};

const call = (effects: Effects, tool = "crm.update"): ToolCall => ({
  callId: "call-1",
  tool,
  input: {},
  effects,
  effectsSource: "declared",
  labelsSeen: [],
});

describe("decide", () => {
  it("returns the first verdict and names its rule", async () => {
    const decision = await decide(
      [
        { name: "no-opinion", decide: () => undefined },
        { name: "first", decide: () => ({ kind: "allow" }) },
        { name: "second", decide: () => ({ kind: "deny", reason: "too late" }) },
      ],
      call("read"),
      ctx,
    );

    expect(decision).toEqual({ kind: "allow", rule: "first" });
  });

  it("denies a call that no rule matches", async () => {
    expect(await decide([], call("read"), ctx)).toMatchObject({
      kind: "deny",
      rule: "no-matching-rule",
    });
  });

  it("denies when a rule throws", async () => {
    const decision = await decide(
      [
        {
          name: "broken",
          decide: () => {
            throw new Error("database down");
          },
        },
        { name: "allow-all", decide: () => ({ kind: "allow" }) },
      ],
      call("read"),
      ctx,
    );

    expect(decision).toEqual({
      kind: "deny",
      rule: "broken",
      reason: "The rule failed: database down",
    });
  });
});

describe("defaultPolicy", () => {
  it("allows reads, asks before writes and denies destructive tools", async () => {
    const policy = defaultPolicy();

    expect(await decide(policy, call("read"), ctx)).toMatchObject({ kind: "allow" });
    expect(await decide(policy, call("write"), ctx)).toMatchObject({
      kind: "ask",
      rule: "ask-before-write",
    });
    expect(await decide(policy, call("destructive"), ctx)).toMatchObject({
      kind: "deny",
      rule: "deny-destructive",
    });
  });

  it("asks before a destructive tool the host listed", async () => {
    const policy = defaultPolicy({ askBeforeDestructive: ["billing.refund"] });

    expect(await decide(policy, call("destructive", "billing.refund"), ctx)).toMatchObject({
      kind: "ask",
    });
    expect(await decide(policy, call("destructive", "crm.deleteAll"), ctx)).toMatchObject({
      kind: "deny",
    });
  });
});
