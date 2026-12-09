// The Anthropic SDK and its tool runner. Needs ANTHROPIC_API_KEY.
import Anthropic from "@anthropic-ai/sdk";
import { terminalApprove } from "@forceps/lockgate";
import { anthropicTools } from "@forceps/lockgate/anthropic";
import { billingCodeTool, QUESTION } from "./shared/billing.ts";

const tools = anthropicTools(await billingCodeTool(), { approve: terminalApprove() });

const message = await new Anthropic().beta.messages.toolRunner({
  model: process.env.MODEL ?? "claude-sonnet-5-5",
  max_tokens: 4096,
  tools: tools.runnables,
  messages: [{ role: "user", content: QUESTION }],
});

for (const block of message.content) if (block.type === "text") console.log(`\n${block.text}`);
