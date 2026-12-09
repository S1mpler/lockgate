import { defineTool, type ToolDescriptor } from "@forceps/lockgate";
import { z } from "zod";
import { billingTools } from "./billing.ts";

const AREAS = {
  crm: ["Contact", "Lead", "Deal", "Note", "Company", "Task"],
  support: ["Ticket", "Macro", "Agent", "Article", "Survey"],
  inventory: ["Product", "Warehouse", "Stock", "Supplier", "PurchaseOrder"],
  shipping: ["Shipment", "Carrier", "Label", "Pickup", "Return"],
  hr: ["Employee", "Team", "Leave", "Review", "Position"],
  analytics: ["Report", "Dashboard", "Metric", "Segment", "Export"],
};

const record = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(["active", "archived"]),
  ownerId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  tags: z.array(z.string()),
});

/**
 * The billing tools inside a larger API: six more areas with five operations on each
 * of their entities, 158 tools in all. The other tools return empty data.
 */
export function largeApi(billing: ToolDescriptor[] = billingTools): ToolDescriptor[] {
  const generated = Object.entries(AREAS).flatMap(([area, entities]) =>
    entities.flatMap((entity) => crudTools(area, entity)),
  );
  return [...billing, ...generated];
}

function crudTools(area: string, entity: string): ToolDescriptor[] {
  const noun = entity.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  const name = (verb: string) => `${area}.${verb}${entity}`;
  return [
    defineTool({
      name: `${name("list")}s`,
      description: `List ${noun}s, newest first. Filter by status and owner, and page with a cursor.`,
      effects: "read",
      input: z.object({
        status: z.enum(["active", "archived"]).optional(),
        ownerId: z.string().optional(),
        cursor: z.string().optional(),
        pageSize: z.number().int().max(100).optional(),
      }),
      output: z.object({ items: z.array(record), nextCursor: z.string().optional() }),
      invoke: () => ({ items: [] }),
    }),
    defineTool({
      name: name("get"),
      description: `Get one ${noun} by its id.`,
      effects: "read",
      input: z.object({ id: z.string() }),
      output: record,
      invoke: ({ id }) => ({
        id,
        name: "",
        status: "active" as const,
        ownerId: "",
        createdAt: "",
        updatedAt: "",
        tags: [],
      }),
    }),
    defineTool({
      name: name("create"),
      description: `Create a ${noun}. Returns the new ${noun}.`,
      effects: "write",
      input: z.object({
        name: z.string(),
        ownerId: z.string(),
        tags: z.array(z.string()).optional(),
      }),
      output: record,
      invoke: () => {
        throw new Error("This example does not create anything.");
      },
    }),
    defineTool({
      name: name("update"),
      description: `Change the name, owner, status or tags of a ${noun}.`,
      effects: "write",
      input: z.object({
        id: z.string(),
        name: z.string().optional(),
        ownerId: z.string().optional(),
        status: z.enum(["active", "archived"]).optional(),
        tags: z.array(z.string()).optional(),
      }),
      output: record,
      invoke: () => {
        throw new Error("This example does not change anything.");
      },
    }),
    defineTool({
      name: name("delete"),
      description: `Delete a ${noun} for good.`,
      effects: "destructive",
      input: z.object({ id: z.string() }),
      output: z.object({ deleted: z.boolean() }),
      invoke: () => {
        throw new Error("This example does not delete anything.");
      },
    }),
  ];
}
