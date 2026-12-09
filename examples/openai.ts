// The OpenAI SDK, Responses API, in a loop of your own. Needs OPENAI_API_KEY.
import { terminalApprove } from "@forceps/lockgate";
import { openaiTools } from "@forceps/lockgate/openai";
import OpenAI from "openai";
import type { ResponseInput } from "openai/resources/responses/responses";
import { billingCodeTool, QUESTION } from "./shared/billing.ts";

const client = new OpenAI();
const tools = openaiTools(await billingCodeTool(), { approve: terminalApprove() });

let input: ResponseInput = [{ role: "user", content: QUESTION }];
let previousResponseId: string | undefined;

for (let turn = 1; turn <= 10; turn++) {
  const response = await client.responses.create({
    model: process.env.MODEL ?? "gpt-5",
    tools: tools.responses.definitions,
    input,
    ...(previousResponseId && { previous_response_id: previousResponseId }),
  });

  const calls = response.output.filter((item) => item.type === "function_call");
  if (calls.length === 0) {
    console.log(`\n${response.output_text}\n\nModel turns: ${turn}.`);
    break;
  }
  input = await Promise.all(calls.map((call) => tools.responses.handle(call)));
  previousResponseId = response.id;
}
