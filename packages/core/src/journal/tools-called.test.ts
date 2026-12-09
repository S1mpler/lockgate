import { describe, expect, it } from "vitest";
import type { Journal, RunEvent } from "./events.js";
import { toolsCalledIn } from "./tools-called.js";

function journalOf(tools: string[]): Journal {
  const events = tools.map(
    (tool, index): RunEvent => ({
      type: "tool.requested",
      callId: `call-${index + 1}`,
      tool,
      input: {},
      runId: "run",
      seq: index,
      at: "2026-12-09T00:00:00.000Z",
    }),
  );
  return { formatVersion: 2, runId: "run", events };
}

describe("toolsCalledIn", () => {
  it("names each tool once, in the order of the first call", () => {
    const journal = journalOf(["crm.getCustomer", "billing.listInvoices", "crm.getCustomer"]);

    expect(toolsCalledIn(journal)).toEqual(["crm.getCustomer", "billing.listInvoices"]);
  });

  it("is empty for a run that called nothing", () => {
    expect(toolsCalledIn(journalOf([]))).toEqual([]);
  });
});
