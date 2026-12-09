import { describe, expect, it } from "vitest";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import { defaultPolicy } from "../policy/default-policy.js";
import { createRegistry } from "../registry/registry.js";
import { unsafeInProcessExecutor } from "../test-support/unsafe-in-process-executor.js";
import { codeMode } from "./code-mode.js";
import { runToEnd } from "./run-to-end.js";

const SCRIPT = `
  const results = [];
  for (const id of ["a", "b"]) {
    try {
      results.push(await codemode.crm.archive({ id }));
    } catch (error) {
      results.push("refused: " + error.message);
    }
  }
  return results;
`;

async function crm() {
  const archive: ToolDescriptor = {
    name: "crm.archive",
    description: "",
    input: { type: "object" },
    effects: "write",
    effectsSource: "declared",
    invoke: async (input) => `archived ${(input as { id: string }).id}`,
  };
  return codeMode({
    registry: await createRegistry([archive]),
    executor: unsafeInProcessExecutor(),
    policy: defaultPolicy(),
  });
}

describe("runToEnd", () => {
  it("asks about each call that needs approval and returns the finished run", async () => {
    const run = await runToEnd(await crm(), { code: SCRIPT }, (pending) =>
      (pending.input as { id: string }).id === "a"
        ? { kind: "allow" }
        : { kind: "deny", reason: "Not b." },
    );

    expect(run).toMatchObject({
      status: "completed",
      value: ["archived a", expect.stringMatching(/^refused: .*Not b\.$/)],
    });
  });

  it("denies every such call when the host has nobody to ask", async () => {
    const run = await runToEnd(await crm(), { code: SCRIPT });

    expect(run).toMatchObject({
      status: "completed",
      value: [expect.stringContaining("nobody to ask"), expect.stringContaining("nobody to ask")],
    });
  });
});
