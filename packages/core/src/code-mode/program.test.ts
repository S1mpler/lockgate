import { describe, expect, it } from "vitest";
import { buildProgram } from "./program.js";

describe("buildProgram", () => {
  it("keeps every line of the script on its own line number", () => {
    const script = "const a = 1;\nconst b = 2;\nreturn a + b;";

    const programLines = buildProgram(script, ["crm.list"]).split("\n");

    expect(programLines[0]).toMatch(/const a = 1;$/);
    expect(programLines[1]).toBe("const b = 2;");
    expect(programLines[2]).toBe("return a + b;");
  });

  it("exposes each tool as a function that calls the bridge with the tool's name", () => {
    const program = buildProgram("", ["crm.list", "ping"]);

    expect(program).toContain(
      '"crm":{"list":(input = {}) => __lockgate_call__("crm.list", input)}',
    );
    expect(program).toContain('"ping":(input = {}) => __lockgate_call__("ping", input)');
  });

  it("survives a script that ends with a line comment", () => {
    const program = buildProgram("return 1; // done", []);

    expect(program.endsWith("\n})()")).toBe(true);
  });
});
