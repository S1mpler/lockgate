// LangChain.js with a LangGraph agent. Needs ANTHROPIC_API_KEY.
import { langchainTool } from "@forceps/lockgate/langchain";
import { ChatAnthropic } from "@langchain/anthropic";
import { createAgent } from "langchain";
import { approveInTerminal, billingCodeTool, QUESTION } from "./shared/billing.ts";

const agent = createAgent({
  model: new ChatAnthropic({ model: process.env.MODEL ?? "claude-sonnet-5-5" }),
  tools: [langchainTool(await billingCodeTool(), { approve: approveInTerminal })],
});

const result = await agent.invoke({ messages: [{ role: "user", content: QUESTION }] });

console.log(`\n${result.messages.at(-1)?.text}`);
