// Counts what each task costs the model with classic tool calling and with lockgate.
// The tools and the scripts run for real. The model is a perfect agent, written out in tasks.ts.
import {
  type CodeTool,
  codeMode,
  createRegistry,
  type Policy,
  type ToolDescriptor,
} from "@forceps/lockgate";
import { quickjs } from "@forceps/lockgate/quickjs";
import { largeApi } from "../examples/shared/large-api.ts";
import { billingTools } from "./billing.ts";
import { type Cost, costOf, type Exchange } from "./conversation.ts";
import { TASKS, type Task, type ToolCalls } from "./tasks.ts";

const ALLOW_ALL: Policy = [{ name: "allow-all", decide: () => ({ kind: "allow" }) }];

/** The tools as a provider receives them: name, description and input schema. */
function classicDefinitions(tools: ToolDescriptor[]): string {
  return JSON.stringify(
    tools.map((tool) => ({
      name: tool.name.replaceAll(".", "_"),
      description: tool.description,
      input_schema: tool.input,
    })),
  );
}

function codeDefinition(code: CodeTool): string {
  return JSON.stringify({
    name: code.name,
    description: code.description,
    input_schema: code.inputSchema,
  });
}

async function classicCost(task: Task, tools: ToolDescriptor[]): Promise<Cost> {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const exchanges: Exchange[] = [];
  const turn = async (calls: ToolCalls) => {
    const outputs = await Promise.all(
      calls.map(({ tool, input }) => byName.get(tool)?.invoke(input, callContext())),
    );
    exchanges.push({
      call: JSON.stringify(calls.map(({ tool, input }) => ({ name: tool, input }))),
      results: outputs.map((output) => JSON.stringify(output)).join("\n"),
    });
    return outputs;
  };
  await task.classic(turn);
  return costOf(classicDefinitions(tools), task.question, exchanges);
}

async function codeCost(task: Task, code: CodeTool, scripts: string[]): Promise<Cost> {
  const exchanges: Exchange[] = [];
  for (const script of scripts) {
    const result = await code.execute({ code: script });
    if (result.status !== "completed") {
      throw new Error(
        `${task.name}: ${JSON.stringify(result.status === "failed" && result.error)}`,
      );
    }
    exchanges.push({
      call: JSON.stringify({ name: "code", input: { code: script } }),
      results: JSON.stringify(result.value),
    });
  }
  return costOf(codeDefinition(code), task.question, exchanges);
}

function callContext() {
  return { runId: "bench", callId: "bench", signal: new AbortController().signal, context: {} };
}

async function codeTools(tools: ToolDescriptor[]) {
  const registry = await createRegistry(tools);
  const options = { registry, executor: quickjs(), policy: ALLOW_ALL };
  return { full: codeMode(options), search: codeMode({ ...options, api: "search" }) };
}

interface Row {
  task: string;
  mode: string;
  cost: Cost;
}

async function scenario(tools: ToolDescriptor[], withSearch: boolean): Promise<Row[]> {
  const code = await codeTools(tools);
  const rows: Row[] = [];
  for (const task of TASKS) {
    const searchScript = `return await codemode.searchTools({ query: ${JSON.stringify(task.searchQuery)} });`;
    rows.push({
      task: task.name,
      mode: "Classic tool calling",
      cost: await classicCost(task, tools),
    });
    rows.push({
      task: task.name,
      mode: "lockgate",
      cost: await codeCost(task, code.full, [task.script]),
    });
    if (withSearch) {
      rows.push({
        task: task.name,
        mode: "lockgate, search mode",
        cost: await codeCost(task, code.search, [searchScript, task.script]),
      });
    }
  }
  return rows;
}

function table(title: string, rows: Row[]): string {
  const baseline = new Map(
    rows.filter((row) => row.mode === "Classic tool calling").map((row) => [row.task, row.cost]),
  );
  const lines = rows.map(({ task, mode, cost }) => {
    const classic = baseline.get(task) as Cost;
    const change =
      mode === "Classic tool calling" ? "" : percent(cost.inputTokens, classic.inputTokens);
    return `| ${task} | ${mode} | ${cost.turns} | ${cost.inputTokens.toLocaleString("en")} | ${change} | ${cost.outputTokens.toLocaleString("en")} |`;
  });
  return [
    `### ${title}`,
    "",
    "| Task | Mode | Model turns | Input tokens | vs classic | Output tokens |",
    "| --- | --- | ---: | ---: | ---: | ---: |",
    ...lines,
  ].join("\n");
}

function percent(value: number, baseline: number): string {
  const change = Math.round(((value - baseline) / baseline) * 100);
  return `${change > 0 ? "+" : ""}${change}%`;
}

const small = await scenario(billingTools, false);
const large = await scenario(largeApi(billingTools), true);

console.log(table(`${billingTools.length} tools`, small));
console.log();
console.log(table(`${largeApi(billingTools).length} tools`, large));
