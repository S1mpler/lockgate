// Search mode with a large API: the prompt lists namespaces, and the model looks up
// the types it needs with `codemode.searchTools`. Needs ANTHROPIC_API_KEY.
import Anthropic from "@anthropic-ai/sdk";
import { codeTool, consoleReporter, terminalApprove } from "@forceps/lockgate";
import { anthropicTools } from "@forceps/lockgate/anthropic";
import { QUESTION } from "./shared/billing.ts";
import { largeApi } from "./shared/large-api.ts";

const tools = largeApi();
const full = await codeTool({ tools });
const search = await codeTool({ tools, watch: consoleReporter(), prompt: { discovery: "search" } });

console.log(`${tools.length} tools.`);
console.log(`Prompt with every type: ${full.description.length} characters.`);
console.log(`Prompt in search mode: ${search.description.length} characters.\n`);

const message = await new Anthropic().beta.messages.toolRunner({
  model: process.env.MODEL ?? "claude-sonnet-5-5",
  max_tokens: 4096,
  tools: anthropicTools(search, { approve: terminalApprove() }).runnables,
  messages: [{ role: "user", content: QUESTION }],
});

for (const block of message.content) if (block.type === "text") console.log(`\n${block.text}`);
