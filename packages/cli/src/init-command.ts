import { type CliIo, EXIT } from "./io.js";
import { UsageError } from "./load-code-tool.js";
import { isStarterAdapter, STARTER_AGENTS, type StarterAgent } from "./starter-agents.js";

export const DEFAULT_CONFIG_PATH = "lockgate.config.ts";
const AGENT_FILE_NAME = "lockgate.agent.ts";

const STARTER_CONFIG = `import { codeTool, defineTool } from "@forceps/lockgate";
import { z } from "zod";

const customers = [
  { id: "acme", name: "Acme Corp", tier: "enterprise" },
  { id: "initech", name: "Initech", tier: "startup" },
];

// Replace these with your own tools. The effect tells the policy what a tool can do:
// "read" runs, "write" asks a person first, "destructive" is refused.
const listCustomers = defineTool({
  name: "crm.listCustomers",
  description: "List customers by tier.",
  effects: "read",
  input: z.object({ tier: z.enum(["all", "enterprise", "startup"]) }),
  output: z.array(z.object({ id: z.string(), name: z.string() })),
  invoke: ({ tier }) => customers.filter((customer) => tier === "all" || customer.tier === tier),
});

const renameCustomer = defineTool({
  name: "crm.renameCustomer",
  description: "Change the name of a customer.",
  effects: "write",
  input: z.object({ id: z.string(), name: z.string() }),
  output: z.object({ renamed: z.boolean() }),
  invoke: ({ id, name }) => {
    const customer = customers.find((candidate) => candidate.id === id);
    if (customer !== undefined) customer.name = name;
    return { renamed: customer !== undefined };
  },
});

/** The code tool your agent gives its model, and the one the lockgate CLI loads. */
export default () => codeTool({ tools: [listCustomers, renameCustomer] });
`;

export interface InitCommandOptions {
  /** Where the module with the tools goes. */
  path?: string;
  /** Also write an agent that gives the code tool to a model through this adapter. */
  adapter?: string;
}

/**
 * Writes a starter module that exports a code tool and, with an adapter, an agent that uses it.
 * It never overwrites a file, and says what to run next.
 */
export async function initCommand(io: CliIo, options: InitCommandOptions = {}): Promise<number> {
  const configPath = options.path ?? DEFAULT_CONFIG_PATH;
  if (options.adapter === undefined) {
    await writeNew(io, configPath, STARTER_CONFIG);
    io.out(nextSteps(configPath, `Wrote ${configPath}.`));
    return EXIT.ok;
  }

  const agent = starterAgentFor(options.adapter);
  const agentPath = siblingOf(configPath, AGENT_FILE_NAME);
  if (await exists(io, agentPath)) throw alreadyThere(agentPath);

  const keptConfig = await exists(io, configPath);
  if (!keptConfig) await io.writeFile(configPath, STARTER_CONFIG);
  await io.writeFile(agentPath, agent.source(`./${fileNameOf(configPath)}`));

  const wrote = keptConfig
    ? `Wrote ${agentPath}. ${configPath} was already there and is unchanged.`
    : `Wrote ${configPath} and ${agentPath}.`;
  io.out(`${nextSteps(configPath, wrote, agent.packages)}\n\n${howToRun(agent, agentPath)}`);
  return EXIT.ok;
}

function starterAgentFor(adapter: string): StarterAgent {
  if (isStarterAdapter(adapter)) return STARTER_AGENTS[adapter];
  throw new UsageError(
    `No adapter "${adapter}". Give one of: ${Object.keys(STARTER_AGENTS).join(", ")}.`,
  );
}

function nextSteps(configPath: string, wrote: string, morePackages: readonly string[] = []) {
  return [
    wrote,
    "",
    "Install what the files import:",
    `  npm install ${["@forceps/lockgate", "zod", ...morePackages].join(" ")}`,
    "",
    "See what the model will read, then run a script without a model:",
    `  npx lockgate typings ${configPath}`,
    `  npx lockgate run ${configPath} --code 'return await codemode.crm.listCustomers({ tier: "all" });'`,
  ].join("\n");
}

function howToRun(agent: StarterAgent, agentPath: string): string {
  if (agent.apiKey === undefined) {
    return `Then add the server to an MCP client. ${agentPath} says how.`;
  }
  return [
    `Then run the agent with a model. It needs ${agent.apiKey}:`,
    `  node ${agentPath}`,
    "",
    "Node before 23.6 needs a loader for TypeScript: npx tsx instead of node.",
  ].join("\n");
}

async function writeNew(io: CliIo, path: string, text: string): Promise<void> {
  if (await exists(io, path)) throw alreadyThere(path);
  await io.writeFile(path, text);
}

function alreadyThere(path: string): UsageError {
  return new UsageError(`${path} is already there. Give another name: lockgate init <file>.`);
}

function siblingOf(path: string, fileName: string): string {
  return `${path.slice(0, path.length - fileNameOf(path).length)}${fileName}`;
}

function fileNameOf(path: string): string {
  return path.split(/[/\\]/).at(-1) ?? path;
}

async function exists(io: CliIo, path: string): Promise<boolean> {
  try {
    await io.readFile(path);
    return true;
  } catch {
    return false;
  }
}
