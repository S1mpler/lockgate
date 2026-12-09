/** A starter agent for one adapter: the file `lockgate init --adapter` writes next to the tools. */
export interface StarterAgent {
  /** The packages the agent needs next to `@forceps/lockgate` and `zod`. */
  packages: readonly string[];
  /** The environment variable with the key of the model's provider. None when the agent calls no model. */
  apiKey?: string;
  /** The agent's source. `configImport` is the specifier of the module with the tools. */
  source(configImport: string): string;
}

const PROMPT = "Rename Initech to Initech Ltd, then list every customer.";

const APPROVAL_NOTE =
  "terminalApprove asks you here before a tool that writes. A deployed application asks its own user.";

const PRINT_EACH_RUN = "onRun: (run) => console.log(formatJournal(run.journal)),";

export const STARTER_AGENTS = {
  "ai-sdk": {
    packages: ["ai"],
    apiKey: "AI_GATEWAY_API_KEY",
    source: (configImport) => `import { formatJournal, terminalApprove } from "@forceps/lockgate";
import { aiSdkTools } from "@forceps/lockgate/ai-sdk";
import { generateText, stepCountIs } from "ai";
import createCodeTool from "${configImport}";

const code = await createCodeTool();

// Needs AI_GATEWAY_API_KEY, or change \`model\` to a provider of your own.
const result = await generateText({
  model: "anthropic/claude-sonnet-5-5",
  prompt: "${PROMPT}",
  tools: aiSdkTools(code, {
    // ${APPROVAL_NOTE}
    approve: terminalApprove(),
    ${PRINT_EACH_RUN}
  }),
  stopWhen: stepCountIs(10),
});

console.log(result.text);
await code.close();
`,
  },

  anthropic: {
    packages: ["@anthropic-ai/sdk"],
    apiKey: "ANTHROPIC_API_KEY",
    source: (configImport) => `import Anthropic from "@anthropic-ai/sdk";
import { formatJournal, terminalApprove } from "@forceps/lockgate";
import { anthropicTools } from "@forceps/lockgate/anthropic";
import createCodeTool from "${configImport}";

const code = await createCodeTool();
const tools = anthropicTools(code, {
  // ${APPROVAL_NOTE}
  approve: terminalApprove(),
  ${PRINT_EACH_RUN}
});

// Needs ANTHROPIC_API_KEY.
const message = await new Anthropic().beta.messages.toolRunner({
  model: "claude-sonnet-5-5",
  max_tokens: 4096,
  tools: tools.runnables,
  messages: [{ role: "user", content: "${PROMPT}" }],
});

for (const block of message.content) if (block.type === "text") console.log(block.text);
await code.close();
`,
  },

  openai: {
    packages: ["openai"],
    apiKey: "OPENAI_API_KEY",
    source: (configImport) => `import { formatJournal, terminalApprove } from "@forceps/lockgate";
import { openaiTools } from "@forceps/lockgate/openai";
import OpenAI from "openai";
import type { ResponseInput } from "openai/resources/responses/responses";
import createCodeTool from "${configImport}";

const code = await createCodeTool();
const tools = openaiTools(code, {
  // ${APPROVAL_NOTE}
  approve: terminalApprove(),
  ${PRINT_EACH_RUN}
});

// Needs OPENAI_API_KEY.
const client = new OpenAI();
let input: ResponseInput = [{ role: "user", content: "${PROMPT}" }];
let previousResponseId: string | undefined;

for (let turn = 1; turn <= 10; turn++) {
  const response = await client.responses.create({
    model: "gpt-5",
    tools: tools.responses.definitions,
    input,
    ...(previousResponseId && { previous_response_id: previousResponseId }),
  });

  const calls = response.output.filter((item) => item.type === "function_call");
  if (calls.length === 0) {
    console.log(response.output_text);
    break;
  }
  input = await Promise.all(calls.map((call) => tools.responses.handle(call)));
  previousResponseId = response.id;
}

await code.close();
`,
  },

  "openai-agents": {
    packages: ["@openai/agents"],
    apiKey: "OPENAI_API_KEY",
    source: (configImport) => `import { formatJournal, terminalApprove } from "@forceps/lockgate";
import { openaiAgentsTools } from "@forceps/lockgate/openai-agents";
import { Agent, run } from "@openai/agents";
import createCodeTool from "${configImport}";

const code = await createCodeTool();

// Needs OPENAI_API_KEY.
const agent = new Agent({
  name: "CRM",
  instructions: "You answer questions about customers and change them when asked.",
  model: "gpt-5",
  tools: openaiAgentsTools(code, {
    // ${APPROVAL_NOTE}
    approve: terminalApprove(),
    ${PRINT_EACH_RUN}
  }),
});

const result = await run(agent, "${PROMPT}");

console.log(result.finalOutput);
await code.close();
`,
  },

  langchain: {
    packages: ["langchain", "@langchain/core", "@langchain/anthropic"],
    apiKey: "ANTHROPIC_API_KEY",
    source: (configImport) => `import { formatJournal, terminalApprove } from "@forceps/lockgate";
import { langchainTools } from "@forceps/lockgate/langchain";
import { createAgent } from "langchain";
import createCodeTool from "${configImport}";

const code = await createCodeTool();

// Needs ANTHROPIC_API_KEY, or change \`model\` to a provider of your own.
const agent = createAgent({
  model: "anthropic:claude-sonnet-5-5",
  tools: langchainTools(code, {
    // ${APPROVAL_NOTE}
    approve: terminalApprove(),
    ${PRINT_EACH_RUN}
  }),
});

const result = await agent.invoke({
  messages: [{ role: "user", content: "${PROMPT}" }],
});

console.log(result.messages.at(-1)?.text);
await code.close();
`,
  },

  "mcp-server": {
    packages: ["@modelcontextprotocol/sdk"],
    source: (
      configImport,
    ) => `// Serves the code tool over stdio to any MCP client, which brings the model:
//
//   claude mcp add crm -- node /absolute/path/to/this/file
//
import { mcpServer } from "@forceps/lockgate/mcp-server";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import createCodeTool from "${configImport}";

const code = await createCodeTool();

// stdout belongs to the MCP protocol, so this file prints nothing.
// "ask-client" lets the person at the client approve each tool that writes.
await mcpServer(code, { name: "crm", approve: "ask-client" }).connect(new StdioServerTransport());
`,
  },
} satisfies Record<string, StarterAgent>;

export type StarterAdapter = keyof typeof STARTER_AGENTS;

export function isStarterAdapter(name: string): name is StarterAdapter {
  return Object.hasOwn(STARTER_AGENTS, name);
}
