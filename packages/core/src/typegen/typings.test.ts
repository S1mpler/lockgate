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
  ping(input: Record<string, unknown>): Promise<unknown>;
};
`);
  });

  it("keeps a description from closing the comment early", () => {
    const typings = generateTypings([tool({ name: "odd", description: "Ends with */ early" })]);

    expect(typings).toContain("/** Ends with *\\/ early */");
  });
});
