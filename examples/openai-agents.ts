// The OpenAI Agents SDK. Needs OPENAI_API_KEY.
import { openaiAgentsTool } from "@forceps/lockgate/openai-agents";
import { Agent, run } from "@openai/agents";
import { approveInTerminal, billingCodeTool, QUESTION } from "./shared/billing.ts";

const agent = new Agent({
  name: "Billing",
  instructions: "You answer questions about customers and invoices.",
  model: process.env.MODEL ?? "gpt-5",
  tools: [openaiAgentsTool(await billingCodeTool(), { approve: approveInTerminal })],
});

const result = await run(agent, QUESTION);

console.log(`\n${result.finalOutput}`);
