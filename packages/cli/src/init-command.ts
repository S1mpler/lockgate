import { type CliIo, EXIT } from "./io.js";
import { UsageError } from "./load-code-tool.js";

export const DEFAULT_CONFIG_PATH = "lockgate.config.ts";

const STARTER_CONFIG = `import { codeTool, defineTool } from "@forceps/lockgate";
import { z } from "zod";

// Replace this with your own tools. The effect tells the policy what a tool can do:
// "read" runs, "write" asks a person first, "destructive" is refused.
const listCustomers = defineTool({
  name: "crm.listCustomers",
  description: "List customers by tier.",
  effects: "read",
  input: z.object({ tier: z.enum(["all", "enterprise", "startup"]) }),
  output: z.array(z.object({ id: z.string(), name: z.string() })),
  invoke: ({ tier }) =>
    [
      { id: "acme", name: "Acme Corp", tier: "enterprise" },
      { id: "initech", name: "Initech", tier: "startup" },
    ].filter((customer) => tier === "all" || customer.tier === tier),
});

/** The code tool your agent gives its model, and the one the lockgate CLI loads. */
export default () => codeTool({ tools: [listCustomers] });
`;

/** Writes a starter module that exports a code tool, and says what to run next. */
export async function initCommand(io: CliIo, path = DEFAULT_CONFIG_PATH): Promise<number> {
  if (await exists(io, path)) {
    throw new UsageError(`${path} is already there. Give another name: lockgate init <file>.`);
  }
  await io.writeFile(path, STARTER_CONFIG);
  io.out(
    [
      `Wrote ${path}.`,
      "",
      "It needs two packages:",
      "  npm install @forceps/lockgate zod",
      "",
      "See what the model will read, then run a script without a model:",
      `  npx lockgate typings ${path}`,
      `  npx lockgate run ${path} --code 'return await codemode.crm.listCustomers({ tier: "all" });'`,
    ].join("\n"),
  );
  return EXIT.ok;
}

async function exists(io: CliIo, path: string): Promise<boolean> {
  try {
    await io.readFile(path);
    return true;
  } catch {
    return false;
  }
}
