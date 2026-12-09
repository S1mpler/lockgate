// The OpenAI Agents SDK. Needs OPENAI_API_KEY.
import { terminalApprove } from "@forceps/lockgate";
import { openaiAgentsTools } from "@forceps/lockgate/openai-agents";
import { Agent, run } from "@openai/agents";
import { billingCodeTool, QUESTION } from "./shared/billing.ts";

const agent = new Agent({
  name: "Billing",
  instructions: "You answer questions about customers and invoices.",
  model: process.env.MODEL ?? "gpt-5",
  tools: openaiAgentsTools(await billingCodeTool(), { approve: terminalApprove() }),
});

const result = await run(agent, QUESTION);

console.log(`\n${result.finalOutput}`);
