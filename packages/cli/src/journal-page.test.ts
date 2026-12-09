import type { Journal } from "@forceps/lockgate-core";
import { describe, expect, it } from "vitest";
import { journalPage } from "./journal-page.js";

const at = (ms: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ms)).toISOString();

describe("journalPage", () => {
  it("escapes what the model and the tools wrote, so the page runs none of it", () => {
    const hostile = '</pre><script>alert("x")</script>';
    const journal: Journal = {
      formatVersion: 1,
      runId: "run-1",
      events: [
        {
          type: "run.started",
          code: `return "${hostile}";`,
          executor: "quickjs",
          capabilities: { isolation: "wasm", network: "none", snapshot: false },
          runId: "run-1",
          seq: 0,
          at: at(0),
        },
        { type: "run.completed", value: hostile, runId: "run-1", seq: 1, at: at(42) },
      ],
    };

    const page = journalPage(journal);

    expect(page).not.toContain("<script>");
    expect(page).toContain("&lt;script&gt;");
    expect(page).toContain("+42 ms");
    expect(page).toContain("status-completed");
  });
});
