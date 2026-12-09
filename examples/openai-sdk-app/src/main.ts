import { codeMode, consoleReporter, createRegistry, defaultRules } from "@forceps/lockgate";
import { openaiTool } from "@forceps/lockgate/openai";
import { quickjs } from "@forceps/lockgate/quickjs";
import OpenAI from "openai";
import type { ResponseInput } from "openai/resources/responses/responses";
import { saveJournal } from "./journal.ts";
import { type SupportAgent, shopTools } from "./shop.ts";
import { askInTerminal, chatInTerminal, printScript } from "./terminal.ts";

// 1. Your tools go into a registry. Each declares its effects: read, write or destructive.
const registry = await createRegistry(shopTools);

// 2. One code tool over all of them. The model sees a typed API and writes a script,
//    the script runs in a QuickJS sandbox, and every tool call it makes passes the policy:
//    reads run, writes wait for a person, destructive calls are refused.
const code = codeMode({
  registry,
  sandbox: { executor: quickjs() },
  rules: defaultRules(),
  watch: consoleReporter(), // prints every step of a run as it happens
});

// 3. The code tool for the OpenAI SDK.
const signedIn: SupportAgent = { name: "Dana from support" };

const codeTool = openaiTool(code, {
  approve: askInTerminal, // answers the calls the policy sends to a person
  context: () => signedIn, // reaches your tools, never the sandbox
  onRun: saveJournal, // every finished run, with the journal of all it did
});

// 4. A plain Responses API loop: call the model, run its function calls, send back the outputs.
const client = new OpenAI(); // reads OPENAI_API_KEY
let previousResponseId: string | undefined;

await chatInTerminal(async (question) => {
  let input: ResponseInput = [{ role: "user", content: question }];

  for (let turn = 0; turn < 8; turn++) {
    const response = await client.responses.create({
      model: process.env.MODEL ?? "gpt-5",
      instructions:
        "You are the support desk of a small online shop. Use the code tool to look up and act.",
      tools: [codeTool.responses.definition],
      input,
      ...(previousResponseId && { previous_response_id: previousResponseId }),
    });
    previousResponseId = response.id;

    const calls = response.output.filter((item) => item.type === "function_call");
    if (calls.length === 0) {
      console.log(response.output_text);
      return;
    }

    calls.forEach(printScript);
    input = await Promise.all(calls.map((call) => codeTool.responses.handle(call)));
  }
});
