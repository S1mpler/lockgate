// The Anthropic SDK and its tool runner. Needs ANTHROPIC_API_KEY.
import Anthropic from "@anthropic-ai/sdk";
import { anthropicTool } from "@forceps/lockgate/anthropic";
import { approveInTerminal, billingCodeTool, QUESTION } from "./shared/billing.ts";

const codeTool = anthropicTool(await billingCodeTool(), { approve: approveInTerminal });

const message = await new Anthropic().beta.messages.toolRunner({
  model: process.env.MODEL ?? "claude-sonnet-5-5",
  max_tokens: 4096,
  tools: [codeTool.runnable],
  messages: [{ role: "user", content: QUESTION }],
});

for (const block of message.content) if (block.type === "text") console.log(`\n${block.text}`);
