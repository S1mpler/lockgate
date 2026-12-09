// The Vercel AI SDK. Needs AI_GATEWAY_API_KEY, or change `model` to a provider of your own.
import { terminalApprove } from "@forceps/lockgate";
import { aiSdkTools } from "@forceps/lockgate/ai-sdk";
import { generateText, stepCountIs } from "ai";
import { billingCodeTool, QUESTION } from "./shared/billing.ts";

const result = await generateText({
  model: process.env.MODEL ?? "anthropic/claude-sonnet-5-5",
  prompt: QUESTION,
  tools: aiSdkTools(await billingCodeTool(), { approve: terminalApprove() }),
  stopWhen: stepCountIs(10),
});

console.log(`\n${result.text}`);
console.log(
  `\nModel turns: ${result.steps.length}. Input tokens: ${result.totalUsage.inputTokens}.`,
);
