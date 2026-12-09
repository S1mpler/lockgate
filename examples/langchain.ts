// LangChain.js with a LangGraph agent. Needs ANTHROPIC_API_KEY.
import { terminalApprove } from "@forceps/lockgate";
import { langchainTools } from "@forceps/lockgate/langchain";
import { ChatAnthropic } from "@langchain/anthropic";
import { createAgent } from "langchain";
import { billingCodeTool, QUESTION } from "./shared/billing.ts";

const agent = createAgent({
  model: new ChatAnthropic({ model: process.env.MODEL ?? "claude-sonnet-5-5" }),
  tools: langchainTools(await billingCodeTool(), { approve: terminalApprove() }),
});

const result = await agent.invoke({ messages: [{ role: "user", content: QUESTION }] });

console.log(`\n${result.messages.at(-1)?.text}`);
