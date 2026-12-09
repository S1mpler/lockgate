import type { CompileResult } from "@forceps/lockgate-core";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { STANDARD_LIBRARY_VERSION } from "./standard-library.generated.js";
import { typescript } from "./typescript-compiler.js";

const BILLING_API = `declare const codemode: {
  billing: {
    listInvoices(input: { customerId: string }): Promise<{ amount: number; status: "open" | "paid" }[]>;
  };
};
`;

function javascriptOf(result: CompileResult): string {
  if (result.status !== "ok") throw new Error(`Rejected: ${JSON.stringify(result.diagnostics)}`);
  return result.javascript;
}

function problemsOf(result: CompileResult): string[] {
  if (result.status !== "rejected") throw new Error(`Compiled: ${result.javascript}`);
  return result.diagnostics.map(({ line, message }) => `${line}: ${message}`);
}

describe("typescript()", () => {
  it("asks the model for TypeScript", () => {
    expect(typescript().language).toBe("typescript");
  });

  it("removes types and leaves every statement where it was", async () => {
    const code = [
      "interface Total { customerId: string; total: number }",
      `const invoices = await codemode.billing.listInvoices({ customerId: "acme" });`,
      "const total: number = invoices.reduce((sum: number, invoice) => sum + invoice.amount, 0);",
      `return { customerId: "acme", total } satisfies Total;`,
    ].join("\n");

    const javascript = javascriptOf(await typescript().compile(code, BILLING_API));

    expect(javascript.split("\n").map((line) => line.trimEnd())).toEqual([
      "",
      `const invoices = await codemode.billing.listInvoices({ customerId: "acme" });`,
      "const total         = invoices.reduce((sum        , invoice) => sum + invoice.amount, 0);",
      `return { customerId: "acme", total }                ;`,
    ]);
    expect(javascript).toHaveLength(code.length);
  });

  it("leaves plain JavaScript unchanged", async () => {
    const code = "const doubled = [1, 2].map((n) => n * 2);\nreturn doubled;";

    expect(javascriptOf(await typescript().compile(code, BILLING_API))).toBe(code);
  });

  it("rejects a property that the tool's output does not have", async () => {
    const result = await typescript().compile(
      [
        `const invoices = await codemode.billing.listInvoices({ customerId: "acme" });`,
        "return invoices.map((invoice) => invoice.amont);",
      ].join("\n"),
      BILLING_API,
    );

    expect(problemsOf(result)).toEqual([
      `2: Property 'amont' does not exist on type '{ amount: number; status: "open" | "paid"; }'. Did you mean 'amount'?`,
    ]);
  });

  it("rejects a tool that does not exist and an input of the wrong type", async () => {
    const result = await typescript().compile(
      [
        "await codemode.billing.listInvoices({ customerId: 42 });",
        "await codemode.billing.deleteEverything({});",
      ].join("\n"),
      BILLING_API,
    );

    expect(problemsOf(result)).toEqual([
      "1: Type 'number' is not assignable to type 'string'.",
      expect.stringMatching(/^2: Property 'deleteEverything' does not exist/),
    ]);
  });

  it("rejects what the sandbox does not have, and accepts the console", async () => {
    const result = await typescript().compile(
      [
        `console.log("starting");`,
        `await fetch("https://example.com");`,
        "setTimeout(() => {}, 10);",
        "return process.env;",
      ].join("\n"),
      BILLING_API,
    );

    expect(problemsOf(result)).toEqual([
      "2: Cannot find name 'fetch'.",
      "3: Cannot find name 'setTimeout'.",
      expect.stringMatching(/^4: Cannot find name 'process'/),
    ]);
  });

  it("rejects code that does not parse", async () => {
    const result = await typescript().compile("const total = ;\nreturn total;", BILLING_API);

    expect(problemsOf(result)).toEqual(["1: Expression expected."]);
  });

  it("rejects imports", async () => {
    const result = await typescript().compile(`import fs from "node:fs";`, BILLING_API);

    expect(result.status).toBe("rejected");
  });

  it("explains TypeScript syntax that is more than types", async () => {
    const result = await typescript().compile(
      [
        "enum Status { Open, Paid }",
        "class Invoice { constructor(private amount: number) {} }",
        "const count = <number>(1 as unknown);",
        "return [Status.Open, new Invoice(1), count];",
      ].join("\n"),
      BILLING_API,
    );

    expect(problemsOf(result)).toEqual([
      "1: Enums are not supported. Use a union of string literals or a plain object.",
      "2: Constructor parameter properties are not supported. Declare the field and assign it in the constructor.",
      "3: Angle-bracket type assertions are not supported. Write `value as Type`.",
    ]);
  });

  it("follows the typings when the tools change between scripts", async () => {
    const compiler = typescript();
    const code = "return await codemode.crm.listCustomers({});";

    const before = await compiler.compile(code, BILLING_API);
    const after = await compiler.compile(
      code,
      "declare const codemode: { crm: { listCustomers(input: {}): Promise<string[]> } };",
    );

    expect(before.status).toBe("rejected");
    expect(after.status).toBe("ok");
  });

  it("only removes types when type-checking is off", async () => {
    const compiler = typescript({ typeCheck: false });

    const unchecked = await compiler.compile(
      "const total: number = codemode.nothing.here();\nreturn total;",
      BILLING_API,
    );
    const broken = await compiler.compile("const total = ;", BILLING_API);

    expect(javascriptOf(unchecked)).toBe(
      "const total         = codemode.nothing.here();\nreturn total;",
    );
    expect(broken.status).toBe("rejected");
  });

  it("carries the standard library of the TypeScript it is built with", () => {
    // After changing the TypeScript version: node scripts/bundle-standard-library.mjs
    expect(STANDARD_LIBRARY_VERSION).toBe(ts.version);
  });

  it("knows the standard library without reading it from disk", async () => {
    const code = [
      "const byStatus = new Map<string, number>();",
      `const invoices = await codemode.billing.listInvoices({ customerId: "acme" });`,
      "for (const { status } of invoices) byStatus.set(status, (byStatus.get(status) ?? 0) + 1);",
      "return Object.fromEntries([...byStatus].toSorted());",
    ].join("\n");

    expect((await typescript().compile(code, BILLING_API)).status).toBe("ok");
  });
});

const POSITIONS_API = `declare const codemode: {
  searchPositions(input: { sizes: ("supramax" | "panamax" | (string & {}))[]; port: string }): Promise<{ count: number }>;
};
`;

const CLOSED_POSITIONS_API = POSITIONS_API.replace(" | (string & {})", "");

describe("typescript() strictness", () => {
  const untypedParameter = [
    "const params = place => ({ sizes: [], port: place });",
    `return await codemode.searchPositions(params("Rotterdam"));`,
  ].join("\n");

  const widenedLiteral = [
    `const sizes = ["supramax", "panamax"];`,
    "const counts = [];",
    `for (const size of sizes) counts.push(await codemode.searchPositions({ sizes: [size], port: "Rotterdam" }));`,
    "return counts;",
  ].join("\n");

  it("checks against open enums in script mode and closed ones in strict mode", () => {
    expect(typescript().checkedTypings).toEqual({ openEnums: true });
    expect(typescript({ strictness: "strict" }).checkedTypings).toEqual({ openEnums: false });
  });

  it("accepts a parameter without a type in a script", async () => {
    expect((await typescript().compile(untypedParameter, POSITIONS_API)).status).toBe("ok");
  });

  it("accepts a string variable where the input lists values", async () => {
    expect((await typescript().compile(widenedLiteral, POSITIONS_API)).status).toBe("ok");
  });

  it("lets a script fill an array it declared empty, and index an object by a string", async () => {
    const code = [
      "const counts = [];",
      `const ports = { rotterdam: "Rotterdam" };`,
      `for (const key of Object.keys(ports)) counts.push(await codemode.searchPositions({ sizes: [], port: ports[key] }));`,
      "return counts.map((found) => found.count);",
    ].join("\n");

    expect((await typescript().compile(code, POSITIONS_API)).status).toBe("ok");
  });

  it("still rejects a value of the wrong type in a script", async () => {
    const result = await typescript().compile(
      `return await codemode.searchPositions({ sizes: [42], port: "Rotterdam" });`,
      POSITIONS_API,
    );

    expect(result.status).toBe("rejected");
  });

  it("says how to fix an untyped parameter in strict mode", async () => {
    const result = await typescript({ strictness: "strict" }).compile(
      untypedParameter,
      CLOSED_POSITIONS_API,
    );

    expect(problemsOf(result)).toEqual([
      "1: Parameter 'place' implicitly has an 'any' type.\nHint: give the parameter a type, for example (place: string) => ... .",
    ]);
  });

  it("says how to fix a string variable for a listed value in strict mode", async () => {
    const result = await typescript({ strictness: "strict" }).compile(
      widenedLiteral,
      CLOSED_POSITIONS_API,
    );

    expect(problemsOf(result)).toEqual([
      expect.stringMatching(
        /^3: Type 'string' is not assignable to type '"supramax" \| "panamax"'\.\nHint: .*"as const"/,
      ),
    ]);
  });
});
