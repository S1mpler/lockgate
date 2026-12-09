import { describe, expect, it } from "vitest";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import { generateTypings } from "./typings.js";

const tool = (overrides: Partial<ToolDescriptor> & { name: string }): ToolDescriptor => ({
  description: "",
  input: { type: "object" },
  effects: "read",
  effectsSource: "declared",
  invoke: async () => null,
  ...overrides,
});

describe("generateTypings", () => {
  it("groups tools by namespace and documents them", () => {
    const typings = generateTypings([
      tool({
        name: "fleet.searchVessels",
        description: "Find vessels that are open in a port.",
        input: { type: "object", properties: { port: { type: "string" } }, required: ["port"] },
        output: {
          type: "array",
          items: { type: "object", properties: { imo: { type: "string" } } },
        },
        examples: [{ input: { port: "Rotterdam" }, output: [{ imo: "9321483" }] }],
      }),
      tool({ name: "ping", description: "Check the connection." }),
    ]);

    expect(typings).toBe(`declare const codemode: {
  fleet: {
    /**
     * Find vessels that are open in a port.
     * @example {"port":"Rotterdam"} → [{"imo":"9321483"}]
     */
    searchVessels(input: {
      port: string;
    }): Promise<{
      imo?: string;
    }[]>;
  };

  /** Check the connection. */
  ping(input?: Record<string, unknown>): Promise<any>;
};
`);
  });

  it("keeps a description from closing the comment early", () => {
    const typings = generateTypings([tool({ name: "odd", description: "Ends with */ early" })]);

    expect(typings).toContain("/** Ends with *\\/ early */");
  });

  it("lets a call leave out an input with no required properties", () => {
    const typings = generateTypings([
      tool({ name: "list", input: { type: "object", properties: { limit: { type: "number" } } } }),
      tool({
        name: "get",
        input: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      }),
    ]);

    expect(typings).toContain("list(input?: {");
    expect(typings).toContain("get(input: {");
  });

  it("types the result of a tool without an output schema as any, so a script can read it", () => {
    const typings = generateTypings([tool({ name: "untyped" })]);

    expect(typings).toContain("untyped(input?: Record<string, unknown>): Promise<any>;");
  });

  it("leaves out the input of a tool the model already has a definition of", () => {
    const typings = generateTypings(
      [
        tool({
          name: "searchPositions",
          description: "Find open positions.",
          input: { type: "object", properties: { port: { type: "string" } }, required: ["port"] },
          output: { type: "number" },
        }),
      ],
      { definedElsewhere: () => "search_positions" },
    );

    expect(typings).toBe(`declare const codemode: {
  /** The tool search_positions, with the same input. */
  searchPositions(input): Promise<number>;
};
`);
  });
});

const POSITION_ROW = {
  type: "object",
  properties: {
    vessel: { type: "string" },
    openPort: { type: "string" },
    openDate: { type: "string" },
    deadweight: { type: "number" },
  },
  required: ["vessel", "openPort", "openDate", "deadweight"],
};

describe("generateTypings with shapes that repeat", () => {
  it("declares a shape once and names it where it is used", () => {
    const typings = generateTypings([
      tool({ name: "search", output: { type: "array", items: POSITION_ROW } }),
      tool({
        name: "compare",
        output: { type: "object", properties: { rows: { type: "array", items: POSITION_ROW } } },
      }),
    ]);

    expect(typings).toBe(`type SearchResult = {
  vessel: string;
  openPort: string;
  openDate: string;
  deadweight: number;
};

declare const codemode: {
  search(input?: Record<string, unknown>): Promise<SearchResult[]>;

  compare(input?: Record<string, unknown>): Promise<{
    rows?: SearchResult[];
  }>;
};
`);
  });

  it("names a shape by its title, or by its definition", () => {
    const titled = { ...POSITION_ROW, title: "Position row" };
    const byRef = {
      type: "array",
      items: { $ref: "#/$defs/OpenVessel" },
      $defs: { OpenVessel: { ...POSITION_ROW, required: ["vessel"] } },
    };
    const typings = generateTypings([
      tool({ name: "search", output: { type: "array", items: titled } }),
      tool({ name: "latest", output: titled }),
      tool({ name: "fleet", output: byRef }),
      tool({ name: "idle", output: byRef }),
    ]);

    expect(typings).toContain("type PositionRow = {");
    expect(typings).toContain("search(input?: Record<string, unknown>): Promise<PositionRow[]>;");
    expect(typings).toContain("type OpenVessel = {");
    expect(typings).toContain("idle(input?: Record<string, unknown>): Promise<OpenVessel[]>;");
  });

  it("gives two shapes that want the same name different names, and takes no name of the language", () => {
    const other = { ...POSITION_ROW, required: ["vessel"] };
    const typings = generateTypings([
      tool({ name: "a", output: { ...POSITION_ROW, title: "Record" } }),
      tool({ name: "b", output: { ...POSITION_ROW, title: "Record" } }),
      tool({ name: "c", output: { ...other, title: "Record" } }),
      tool({ name: "d", output: { ...other, title: "Record" } }),
    ]);

    expect(typings).toContain("type Record2 = {");
    expect(typings).toContain("type Record3 = {");
    expect(typings).not.toContain("type Record = {");
  });

  it("declares a shape before the shape that uses it, and what a shared shape holds only once", () => {
    const voyage = {
      type: "object",
      properties: { position: POSITION_ROW, lastPosition: POSITION_ROW, cargo: { type: "string" } },
    };
    const typings = generateTypings([
      tool({ name: "current", output: voyage }),
      tool({ name: "planned", output: voyage }),
    ]);

    expect(typings.indexOf("type Position = {")).toBeLessThan(
      typings.indexOf("type CurrentResult = {"),
    );
    expect(typings).toContain("  position?: Position;\n  lastPosition?: Position;");
    expect(typings.match(/deadweight/g)).toHaveLength(1);
  });

  it("keeps a short shape and a shape used once where they are", () => {
    const point = { type: "object", properties: { lat: { type: "number" } } };
    const typings = generateTypings([
      tool({ name: "here", output: point }),
      tool({ name: "there", output: point }),
      tool({ name: "search", output: POSITION_ROW }),
    ]);

    expect(typings.startsWith("declare const codemode")).toBe(true);
  });
});

describe("generateTypings for inputs", () => {
  const strictInput = {
    type: "object",
    properties: {
      port: { type: "string" },
      size: { anyOf: [{ enum: ["supramax", "panamax"] }, { type: "null" }] },
      limit: { type: ["integer", "null"] },
    },
    required: ["port", "size", "limit"],
  };

  it("lets a required property that may be null be left out, when asked", () => {
    const typings = generateTypings([tool({ name: "search", input: strictInput })], {
      inputs: { nullableAsOptional: true },
    });

    expect(typings).toContain(`search(input: {
    port: string;
    size?: ("supramax" | "panamax") | null;
    limit?: number | null;
  }): Promise<any>;`);
  });

  it("lets a call leave out an input whose required properties may all be null", () => {
    const allNullable = { ...strictInput, required: ["size", "limit"] };
    const typings = generateTypings([tool({ name: "search", input: allNullable })], {
      inputs: { nullableAsOptional: true },
    });

    expect(typings).toContain("search(input?: {");
  });

  it("lets a string enum of an input take any string, when asked, and leaves outputs as they are", () => {
    const sizes = { enum: ["supramax", "panamax"] };
    const typings = generateTypings(
      [
        tool({
          name: "search",
          input: { type: "object", properties: { size: sizes, count: { enum: [1, 2] } } },
          output: sizes,
        }),
      ],
      { inputs: { openEnums: true } },
    );

    expect(typings).toContain(`size?: "supramax" | "panamax" | (string & {});`);
    expect(typings).toContain("count?: 1 | 2;");
    expect(typings).toContain(`Promise<"supramax" | "panamax">`);
  });
});
