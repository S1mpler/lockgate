import {
  codeMode,
  createRegistry,
  defaultRules,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { generateText, type ModelMessage, stepCountIs } from "ai";
import * as mocks from "ai/test";
import { describe, expect, it } from "vitest";
import { aiSdkWaitingTool } from "./ai-sdk-waiting-tool.js";

const ARCHIVE = `
  try {
    return await codemode.crm.archive({ id: "acme" });
  } catch (error) {
    return "not archived: " + error.message;
  }
`;

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** AI SDK 7 tests with a model of specification 4, AI SDK 6 with one of specification 3. */
const MockLanguageModel: typeof mocks.MockLanguageModelV4 =
  mocks.MockLanguageModelV4 ?? (mocks as Record<string, unknown>).MockLanguageModelV3;

/** A model that calls the code tool with the script once, and answers in text when it sees a tool result. */
function modelWriting(script: string) {
  const prompts: string[] = [];
  const model = new MockLanguageModel({
    doGenerate: async ({ prompt }) => {
      prompts.push(JSON.stringify(prompt));
      return prompt.some((message) => message.role === "tool")
        ? {
            content: [{ type: "text" as const, text: "Done." }],
            finishReason: { unified: "stop" as const, raw: undefined },
            usage,
            warnings: [],
          }
        : {
            content: [
              {
                type: "tool-call" as const,
                toolCallId: "tool-call-1",
                toolName: "code",
                input: JSON.stringify({ code: script }),
              },
            ],
            finishReason: { unified: "tool-calls" as const, raw: undefined },
            usage,
            warnings: [],
          };
    },
  });
  return { model, prompts };
}

/** A fresh code tool, as a new process would build it, and the tools it really ran. */
async function crmInANewProcess() {
  const invoked: string[] = [];
  const archive: ToolDescriptor = {
    name: "crm.archive",
    description: "",
    input: { type: "object" },
    effects: "write",
    effectsSource: "declared",
    invoke: async () => {
      invoked.push("crm.archive");
      return "archived";
    },
  };
  const code = codeMode({
    registry: await createRegistry([archive]),
    sandbox: { executor: fakeExecutor() },
    rules: defaultRules(),
  });
  return { waitingTool: aiSdkWaitingTool(code), invoked };
}

const stored = <T>(value: T): T => JSON.parse(JSON.stringify(value));

async function stoppedAtTheArchive() {
  const { waitingTool, invoked } = await crmInANewProcess();
  const { model, prompts } = modelWriting(ARCHIVE);
  const question: ModelMessage[] = [{ role: "user", content: "Archive Acme." }];

  const result = await generateText({
    model,
    messages: question,
    tools: { code: waitingTool.tool },
    stopWhen: [stepCountIs(5), waitingTool.stopWhenWaiting],
  });

  const [waiting] = waitingTool.waitingCalls(result.toolResults);
  if (waiting === undefined) throw new Error("Expected a waiting call.");
  const messages = [...question, ...result.response.messages];
  return { waiting: stored(waiting), messages: stored(messages), prompts, invoked, result };
}

describe("aiSdkWaitingTool", () => {
  it("stops generateText at the call that needs a person, without running it", async () => {
    const { waiting, messages, prompts, invoked, result } = await stoppedAtTheArchive();

    expect(waiting).toMatchObject({ callId: "tool-call-1", pending: { tool: "crm.archive" } });
    expect(result.text).toBe("");
    expect(prompts).toHaveLength(1);
    expect(invoked).toEqual([]);
    expect(JSON.stringify(messages)).toContain("waits for a person's approval");
    expect(JSON.stringify(messages)).not.toContain("run.started");
  });

  it("finishes in another process after the answer, and the model sees the value", async () => {
    const { waiting, messages } = await stoppedAtTheArchive();
    const later = await crmInANewProcess();
    const { model, prompts } = modelWriting(ARCHIVE);

    const step = await later.waitingTool.resume(waiting, { kind: "allow" }, messages);
    if (step.status !== "done") throw new Error("Expected the call to finish.");
    const result = await generateText({
      model,
      messages: step.messages,
      tools: { code: later.waitingTool.tool },
      stopWhen: [stepCountIs(5), later.waitingTool.stopWhenWaiting],
    });

    expect(later.invoked).toEqual(["crm.archive"]);
    expect(result.text).toBe("Done.");
    expect(prompts[0]).toContain('"archived"');
    expect(prompts[0]).not.toContain("waits for a person's approval");
  });

  it("hands a denial to the script", async () => {
    const { waiting, messages } = await stoppedAtTheArchive();
    const later = await crmInANewProcess();

    const step = await later.waitingTool.resume(
      waiting,
      { kind: "deny", reason: "Not today." },
      messages,
    );

    expect(JSON.stringify(step)).toMatch(/not archived: .*Not today\./);
    expect(later.invoked).toEqual([]);
  });

  it("says so when the messages do not belong to the waiting call", async () => {
    const { waiting } = await stoppedAtTheArchive();
    const later = await crmInANewProcess();

    await expect(later.waitingTool.resume(waiting, { kind: "allow" }, [])).rejects.toThrow(
      /no tool result for call "tool-call-1"/,
    );
  });

  it("runs a script that needs nobody straight through", async () => {
    const { waitingTool } = await crmInANewProcess();
    const { model, prompts } = modelWriting("return 1 + 1;");

    const result = await generateText({
      model,
      prompt: "Add.",
      tools: { code: waitingTool.tool },
      stopWhen: [stepCountIs(5), waitingTool.stopWhenWaiting],
    });

    expect(result.text).toBe("Done.");
    expect(prompts[1]).toContain('"value":2');
  });
});
