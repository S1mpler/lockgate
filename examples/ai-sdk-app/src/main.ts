import { codeMode, consoleReporter, createRegistry, defaultRules } from "@forceps/lockgate";
import { aiSdkTool } from "@forceps/lockgate/ai-sdk";
import { quickjs } from "@forceps/lockgate/quickjs";
import { type ModelMessage, stepCountIs, streamText } from "ai";
import { saveJournal } from "./journal.ts";
import { type SupportAgent, shopTools } from "./shop.ts";
import { askInTerminal, chatInTerminal, printStream } from "./terminal.ts";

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

// 3. The code tool as an AI SDK tool.
const signedIn: SupportAgent = { name: "Dana from support" };

const tools = {
  code: aiSdkTool(code, {
    approve: askInTerminal, // answers the calls the policy sends to a person
    context: () => signedIn, // reaches your tools, never the sandbox
    onRun: saveJournal, // every finished run, with the journal of all it did
  }),
};

// 4. A plain AI SDK chat. lockgate is only the `tools` it passes.
const messages: ModelMessage[] = [];

await chatInTerminal(async (question) => {
  messages.push({ role: "user", content: question });

  const result = streamText({
    model: process.env.MODEL ?? "anthropic/claude-sonnet-5-5",
    system:
      "You are the support desk of a small online shop. Use the code tool to look up and act.",
    messages,
    tools,
    stopWhen: stepCountIs(8),
  });
  await printStream(result.fullStream);

  messages.push(...(await result.response).messages);
});
