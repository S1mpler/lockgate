import { describe, expect, it } from "vitest";
import type { ToolDescriptor } from "../descriptor/descriptor.js";
import { createRegistry } from "./registry.js";

const tool = (name: string, description = ""): ToolDescriptor => ({
  name,
  description,
  input: { type: "object" },
  effects: "read",
  effectsSource: "declared",
  invoke: async () => null,
});

describe("createRegistry", () => {
  it("collects single tools and tool sources", async () => {
    const registry = await createRegistry([
      tool("ping"),
      { name: "crm", load: async () => [tool("crm.list"), tool("crm.get")] },
    ]);

    expect(registry.list().map((t) => t.name)).toEqual(["ping", "crm.list", "crm.get"]);
    expect(registry.get("crm.get")?.name).toBe("crm.get");
    expect(registry.get("missing")).toBeUndefined();
  });

  it("rejects names that collide and keeps what it had", async () => {
    const registry = await createRegistry([tool("crm.list")]);

    await expect(registry.add(tool("crm"))).rejects.toThrow(/collides/);
    await expect(registry.add(tool("crm.list"))).rejects.toThrow(/collides/);
    expect(registry.list()).toHaveLength(1);
  });

  it("searches names and descriptions, names first", async () => {
    const registry = await createRegistry([
      tool("mail.send", "Send an invoice by email."),
      tool("billing.listInvoices", "List what a customer owes."),
      tool("crm.listCustomers", "List customers."),
    ]);

    expect(registry.search("invoice").map((t) => t.name)).toEqual([
      "billing.listInvoices",
      "mail.send",
    ]);
    expect(registry.search("list", 1)).toHaveLength(1);
    expect(registry.search("vessel")).toEqual([]);
  });

  it("generates typings for a filtered set of tools", async () => {
    const registry = await createRegistry([tool("crm.list"), tool("mail.send")]);

    const typings = registry.typings((t) => t.name.startsWith("crm."));

    expect(typings).toContain("crm: {");
    expect(typings).not.toContain("mail");
  });

  it("closes every source it loaded, once", async () => {
    const closed: string[] = [];
    const source = (name: string) => ({
      name,
      load: async () => [tool(`${name}.list`)],
      close: async () => {
        closed.push(name);
      },
    });
    const registry = await createRegistry([source("crm"), tool("ping")]);
    await registry.add(source("mail"));
    await registry.add({ name: "plain", load: async () => [tool("plain.get")] });

    await registry.close();
    await registry.close();

    expect(closed).toEqual(["crm", "mail"]);
  });

  it("closes the other sources when one fails, then throws that failure", async () => {
    const closed: string[] = [];
    const registry = await createRegistry([
      {
        name: "crm",
        load: async () => [tool("crm.list")],
        close: async () => {
          throw new Error("crm did not close");
        },
      },
      {
        name: "mail",
        load: async () => [tool("mail.send")],
        close: async () => {
          closed.push("mail");
        },
      },
    ]);

    await expect(registry.close()).rejects.toThrow("crm did not close");
    expect(closed).toEqual(["mail"]);
  });
});
