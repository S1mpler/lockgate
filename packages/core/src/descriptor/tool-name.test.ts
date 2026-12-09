import { describe, expect, it } from "vitest";
import { assertValidToolName, buildToolTree, isNamespace } from "./tool-name.js";

describe("tool names", () => {
  it("accepts dotted identifiers", () => {
    expect(() => assertValidToolName("github.issues.create")).not.toThrow();
    expect(() => assertValidToolName("ping")).not.toThrow();
  });

  it("rejects parts that are not identifiers", () => {
    expect(() => assertValidToolName("github.create-issue")).toThrow(/identifier/);
    expect(() => assertValidToolName("github..create")).toThrow(/identifier/);
  });

  it("nests tools under their namespaces", () => {
    const tree = buildToolTree([
      ["crm.list", 1],
      ["crm.get", 2],
      ["ping", 3],
    ]);

    const crm = tree.get("crm");
    expect(crm !== undefined && isNamespace(crm) && [...crm.keys()]).toEqual(["list", "get"]);
    expect(tree.get("ping")).toBe(3);
  });

  it("rejects a name that is both a tool and a namespace", () => {
    expect(() =>
      buildToolTree([
        ["crm", 1],
        ["crm.list", 2],
      ]),
    ).toThrow(/collides/);
    expect(() =>
      buildToolTree([
        ["crm.list", 1],
        ["crm", 2],
      ]),
    ).toThrow(/collides/);
    expect(() =>
      buildToolTree([
        ["crm.list", 1],
        ["crm.list", 2],
      ]),
    ).toThrow(/collides/);
  });
});
