# Proposal v2: Portable Code Mode Layer for Node

Dec 9, 2026 · @Stanislav Dior

## Summary

The package adds Code Mode to an agent that already exists. It is a component, not a harness. The app keeps its own agent loop, prompts, memory and UI. The package replaces many separate tool calls with one `code` tool: the model writes TypeScript against a typed API, and a sandbox runs it.

**Problem.** With many tools, tool definitions and intermediate results fill the context window, and multi-step work needs many round trips through the model.

**Gap.** Cloudflare's `@cloudflare/codemode` depends on the Cloudflare runtime (Worker Loader, V8 isolates). Anthropic's Programmatic Tool Calling works only through the Claude API. No well-known portable option exists for plain Node with any model and any sandbox.

**Analogy.** Prisma is not a web framework. It is the database layer you add to Express, Next.js or Nest. This package is the tool execution layer you add to Vercel AI SDK, Mastra, the Anthropic SDK, the OpenAI SDK or your own loop.

**Strategy.** Users first, format second. If the package gains users, its tool descriptor and policy format can become a shared standard later.

## How Code Mode works

Code Mode turns tools into a TypeScript API and lets the model write code against it. Cloudflare's implementation has four steps:

1. **Tools become a TypeScript API.** MCP tools are converted into a short `.d.ts` file with typed functions and doc comments.
2. **The model gets one tool that takes code.** Its input is `{ code: string }`. The model writes one script that calls several functions, with loops, conditions and filters.
3. **The code runs in a fresh isolate.** Cloudflare starts a new V8 isolate (Dynamic Worker) per run. It starts in milliseconds, has no internet access by default, and is discarded after the run.
4. **Tool calls go back to the host.** Inside the sandbox, `codemode.someTool()` is an RPC binding to the agent. The agent runs the real tool with its API keys and returns the result. Only the script's final output enters the model's context.

**Why it helps.** Models have seen far more real TypeScript than tool-call examples. Cloudflare reports that agents handle more and more complex tools this way. Intermediate data also stays out of the context.

**Two patterns.**

- **Single code tool:** each upstream tool becomes a typed method. For a manageable set of tools.
- **Search + execute:** for very large APIs. The Cloudflare API MCP server covers the whole Cloudflare API with two tools in about 1,000 tokens. The model first searches the API spec with code, then calls the endpoints it found.

**What this package replaces.** Steps 3 and 4 depend on Cloudflare's runtime. The package replaces them with executors that you can plug in on plain Node.

## Worked example

The model reads the generated types and writes code against them, as a developer writes code against an SDK.

**1. What the model gets (generated from the tools):**

```typescript
declare const codemode: {
  /** Find vessels that are open in a port within a date range. */
  searchVessels(input: {
    port: string;
    from: string;
    to: string;
  }): Promise<{ imo: string; name: string; dwt: number; openDate: string }[]>;

  /** Get the latest charter rate for a vessel, in USD per day. */
  getCharterRate(input: { imo: string }): Promise<{ usdPerDay: number }>;
};
```

**2. What the model writes, in one tool call:**

```typescript
const vessels = await codemode.searchVessels({
  port: "Rotterdam", from: "2026-12-15", to: "2026-12-31",
});

const big = vessels.filter(v => v.dwt > 50_000);

const rates = await Promise.all(
  big.map(async v => ({ name: v.name, ...(await codemode.getCharterRate({ imo: v.imo })) }))
);

return rates.sort((a, b) => a.usdPerDay - b.usdPerDay).slice(0, 3);
```

**3. What goes back into the context:** only the 3 cheapest vessels. The full vessel list and all rate lookups stay in the sandbox.

With native tool calling, the same task needs 1 search call plus one rate call per vessel, and every result passes through the model.

## Positioning

Recommended: build the component first. A full harness can come later as a short reference example built on top of it.

|                          | Component (this proposal)                      | Full Code Mode harness                             |
| ------------------------ | ---------------------------------------------- | -------------------------------------------------- |
| What the user gets       | Code Mode added to the stack they already have | A complete agent that works out of the box         |
| Competes with            | Almost nothing portable                        | Mastra, AI SDK agents, LangChain, Claude Agent SDK |
| Adoption                 | Easy: add one tool                             | Hard: the team must move to a new framework        |
| Scope for one maintainer | Realistic                                      | Very large                                         |

**Who uses it**

- **App developers** with an AI feature that has many tools, for example a SaaS product agent that uses CRM, email and internal APIs.
- **Harness and framework authors** who want Code Mode without building sandboxing, typegen and approvals themselves.
- **MCP server authors** who want to offer the `search` + `execute` pattern.

**What it does not do**

- It does not run the conversation loop.
- It does not manage prompts, memory or the UI.
- It does not choose the model.
- It does not define a prompt or skill format. AGENTS.md and Agent Skills already cover that.

## Architecture

```text
 tool sources            registry                 model
 (MCP, Zod, ...)  ──▶  ToolDescriptor[]  ──▶  .d.ts + one `code` tool
                                                   │ writes TypeScript
                                                   ▼
 host: tool.invoke() ◀── policy ◀── bridge ◀── executor (sandbox)
        (secrets)      allow/deny/ask           runs the script
```

The model never calls tools directly. It writes code, the sandbox runs it, and each tool call goes back through the bridge and the policy before the host runs the real tool. Secrets stay in the host.

## Core interfaces and integration

> Revised on Dec 9, 2026 after an architecture review. The reasons are in
> [decisions 0005–0011](decisions/README.md).

**Integration.** The app's loop does not change. It gets one tool in place of many:

```typescript
import { codeMode, createRegistry, defaultPolicy, defineTool } from "lockgate";
import { aiSdkTool } from "lockgate/ai-sdk";
import { mcp } from "lockgate/mcp";
import { quickjs } from "lockgate/quickjs";

const getVessel = defineTool({
  name: "fleet.getVessel",
  description: "Get a vessel by its IMO number.",
  effects: "read",
  input: z.object({ imo: z.string() }), // any Standard Schema: Zod, Valibot, ArkType
  invoke: ({ imo }) => fleet.get(imo),
});

const registry = await createRegistry([mcp("https://crm.example.com/mcp"), getVessel]);

const code = codeMode({
  registry,
  executor: quickjs(),
  policy: defaultPolicy(),
  onEvent: (event) => logger.debug(event),
});

await generateText({ model, tools: { code: aiSdkTool(code) }, prompt });
```

`code` is a plain object: a name, a description, an input schema and an `execute`
function. A framework without an adapter needs about five lines to use it.

**Per-user data.** Tools are defined once. The host passes its own context with
each run, and every `invoke` and every policy rule receives it. The model never
sees it and cannot choose whose data it reads:

```typescript
const listMyInvoices = defineTool({
  name: "billing.listMyInvoices",
  description: "List the signed-in customer's invoices, newest first.",
  effects: "read",
  input: z.object({ limit: z.number().default(20) }),
  invoke: ({ limit }, { context }: CallContext<Session>) =>
    db.invoice.findMany({ where: { customerId: context.customerId }, take: limit }),
});

const ownChargesOnly: PolicyRule = {
  name: "own-charges-only",
  decide: (call, { context }: CallContext<Session>) =>
    call.tool === "billing.refund" && !context.chargeIds.includes(call.input.chargeId)
      ? { kind: "deny", reason: "This charge belongs to another customer." }
      : undefined,
};

await code.execute({ code }, { context: session });
```

**A run has four stages.** Each stage writes events to one journal.

```text
 code ──▶ compile ──▶ execute ──▶ bridge ──▶ policy ──▶ tool.invoke()
          strip types   sandbox     one wire     named      host, with
          type-check                protocol     rules      secrets
                 └──────────┴───────────┴───────────┴──▶ journal
```

**Interfaces (sketch).**

```typescript
// 1. One descriptor for every tool, whatever its source.
export interface ToolDescriptor {
  name: string; // "github.createIssue"
  namespace: string; // "github"
  description: string;
  input: JSONSchema; // sources convert Standard Schema, MCP and OpenAPI to JSON Schema
  output?: JSONSchema; // often missing for MCP tools
  outputSource?: "declared" | "inferred";
  effects: "read" | "write" | "destructive"; // never missing
  effectsSource: "declared" | "hinted" | "assumed"; // host said so | server said so | unknown, so "write"
  examples?: Array<{ input: unknown; output?: unknown }>;
  invoke(input: unknown, ctx: CallContext): Promise<unknown>;
}

export interface CallContext<HostContext = unknown> {
  runId: string;
  callId: string;
  signal: AbortSignal;
  context: HostContext; // what the host passed to execute(): session, tenant, user
  traceContext?: TraceContext; // the host's trace, so spans nest under it
}

// Per-run input from the host. None of it enters the sandbox or the journal.
export interface RunOptions<HostContext = unknown> {
  context?: HostContext;
  signal?: AbortSignal;
  traceContext?: TraceContext;
}

// 2. A registry that collects tools and produces the model-facing API.
export interface ToolRegistry {
  add(source: ToolSource): Promise<void>;
  list(): ToolDescriptor[];
  search(query: string, limit?: number): ToolDescriptor[];
  typings(filter?: (t: ToolDescriptor) => boolean): string; // .d.ts text
}

// 3. A compiler turns the model's TypeScript into JavaScript before anything runs.
export interface Compiler {
  compile(code: string, typings: string): Promise<CompileResult>;
}

export type CompileResult =
  | { status: "ok"; javascript: string; sourceMap: SourceMap }
  | { status: "rejected"; diagnostics: Diagnostic[] }; // goes back to the model, no sandbox run

// 4. An executor runs JavaScript and bridges tool calls back to the host.
export interface Executor {
  readonly name: string;
  readonly capabilities: ExecutorCapabilities;
  run(req: RunRequest): Promise<RunResult>;
  restore?(snapshot: Snapshot, req: RunRequest): Promise<RunResult>; // only with capabilities.snapshot
}

export interface ExecutorCapabilities {
  isolation: "wasm" | "isolate" | "process" | "container" | "microvm";
  network: "none" | "configurable";
  snapshot: boolean;
}

export interface RunRequest {
  runId: string;
  javascript: string;
  bridge: Bridge;
  limits: { timeoutMs: number; memoryMb?: number; maxToolCalls?: number; maxOutputBytes?: number };
  signal: AbortSignal;
  emit(event: SandboxEvent): void; // console output and limit warnings
}

// The bridge is one JSON protocol. In-process, subprocess and remote executors all speak it.
export type Bridge = (request: BridgeRequest) => Promise<BridgeResponse>;
export type BridgeRequest = { callId: string; tool: string; input: Json };
export type BridgeResponse =
  | { status: "ok"; output: Json }
  | { status: "error"; message: string }
  | { status: "suspend" }; // the executor stops the script

export type RunResult =
  | { status: "completed"; value: Json }
  | { status: "failed"; error: RunError }
  | { status: "suspended"; snapshot?: Snapshot };

// 5. A policy is a list of named rules. The first rule with a verdict wins.
export type Verdict =
  | { kind: "allow" }
  | { kind: "deny"; reason: string }
  | { kind: "ask"; prompt: string };

export interface PolicyRule {
  name: string; // shows up in the journal: "denied by no-destructive-tools"
  decide(call: ToolCall, ctx: CallContext): Verdict | undefined | Promise<Verdict | undefined>;
}

export type Decision = Verdict & { rule: string };
// No rule has a verdict → { kind: "deny", rule: "no-matching-rule" }.

// 6. The journal is the one record of a run: trace, audit log and replay log.
export type RunEvent = { runId: string; seq: number; at: string } & (
  | { type: "run.started"; code: string; executor: string; capabilities: ExecutorCapabilities }
  | { type: "compile.rejected"; diagnostics: Diagnostic[] }
  | { type: "tool.requested"; callId: string; tool: string; input: Json }
  | { type: "policy.decided"; callId: string; decision: Decision }
  | { type: "tool.completed"; callId: string; output: Json; durationMs: number }
  | { type: "tool.failed"; callId: string; message: string; durationMs: number }
  | { type: "sandbox.log"; level: "log" | "warn" | "error"; message: string }
  | { type: "run.suspended"; callId: string }
  | { type: "run.completed"; value: Json; truncated: boolean }
  | { type: "run.failed"; error: RunError }
);

export interface Journal {
  formatVersion: 1; // approvals can outlive a package upgrade
  runId: string;
  events: RunEvent[];
}

// 7. The code tool, in no framework's format.
export interface CodeTool {
  name: string;
  description: string; // the prompt the model sees; override it with codeMode({ describe })
  inputSchema: JSONSchema; // { code: string }
  typings: string; // the .d.ts the model sees
  execute(input: { code: string }, options?: RunOptions): Promise<CodeResult>;
  resume(journal: Journal, answer: Verdict, options?: RunOptions): Promise<CodeResult>;
}

export type CodeResult =
  | { status: "completed"; value: Json; journal: Journal }
  | { status: "failed"; error: RunError; journal: Journal }
  | { status: "suspended"; pending: ToolCall; journal: Journal };

// RunError points back into the code the model wrote, for its retry.
export interface RunError {
  message: string;
  line?: number; // mapped through the compiler's source map
  codeExcerpt?: string; // a few lines around the failure
  callId?: string; // set when a tool call failed
}
```

## Type quality and the error loop

The quality of the generated code depends on the quality of the types. These two features are the main way the package can do better than a simple wrapper.

**Type quality**

- Good doc comments and exact return types give correct code on the first try.
- Many MCP tools have no output schema. The return type becomes `unknown`, the model guesses field names, and scripts fail more often.
- **Inferred output types:** in development, and with the developer's consent, the package records real outputs, infers a JSON Schema from them, and stores it as `outputSource: "inferred"` in a file in the developer's repository, like a lockfile. Type changes then show up in pull requests. The next typegen gives the model real return types.
- Tool examples (`examples` in the descriptor) go into the doc comments, so the model sees typical inputs and outputs.

**The error loop**

- The compiler checks the script against the generated types before it runs. A type error goes back to the model without a sandbox run.
- If the script throws, the error goes back to the model, and the model writes a fixed script.
- A `RunError` names the line, shows a few lines of code around it, and names the failed tool call when there is one.
- Clear errors reduce the number of retries, which saves tokens and time.
- A limit on retries per step prevents loops.

## Executors and security model

The sandbox is the security boundary. The package must never present a weak option as safe.

| Executor                             | Isolation                                      | Cost and speed                  | Suspend / resume                 | Target milestone |
| ------------------------------------ | ---------------------------------------------- | ------------------------------- | -------------------------------- | ---------------- |
| QuickJS-WASM (in process)            | WASM memory isolation, no host APIs by default | Very cheap, fast start          | Replay                           | v0.1             |
| Subprocess / container (local)       | OS process or container                        | Medium                          | Replay                           | v0.3             |
| Remote sandbox (E2B, Vercel Sandbox) | MicroVM, managed by provider                   | Network latency, per-use cost   | Replay; snapshot where supported | v0.3             |
| Cloudflare Dynamic Worker            | V8 isolate, managed by Cloudflare              | Low; needs a Cloudflare account | Provider API                     | v0.5             |

**Rules**

- `node:vm` is not a security boundary. The package will not ship it as an executor.
- The sandbox gets no network, no file system and no environment variables by default. It reaches the outside world only through the tool bridge.
- Secrets stay in the host. Tool `invoke()` runs in the host, never in the sandbox.
- Each run has hard limits: time, memory, number of tool calls, output size.
- The docs state the threat model for each executor in plain words.
- Each executor declares its `capabilities` as data: isolation level, network access, snapshot support. The host can assert on them, and every run records them.
- Every executor passes the shared conformance tests in `@lockgate/testkit`.

## Policy, approvals and pause/resume

Each tool call from the sandbox goes to a policy before it runs. A policy is a list of named rules; the first rule with a verdict wins, and a call that no rule matches is denied. The decision records the rule's name. The policy returns `allow`, `deny` or `ask`, the same vocabulary that Claude Code, Codex CLI, Gemini CLI and Copilot CLI use for hooks.

**Default policy:** allow `read` tools, ask for `write` tools, deny `destructive` tools unless the host allows them explicitly.

**Unknown effects fail closed.** A tool with no declared effect is treated as `write`. Effect hints from an MCP server are used only when the host opts in for that server, and the descriptor records where the value came from (`effectsSource`).

**The hard case: `ask` in the middle of a script.** The script must stop, wait for a human, then continue. Two approaches:

1. **Replay (v0.2 default).** Record each completed tool call and its result. After the human answers, run the script again from the start. The bridge returns recorded results for earlier calls and does not call the tools again. This works with every executor, but the code must be deterministic: use a fixed seed for `Math.random` and a fixed clock.
2. **Snapshot (later).** Save the sandbox memory state and restore it after the answer. Faster and exact, but only some executors support it.

A `CodeResult` with `status: "suspended"` carries the journal. The host stores it (database, durable workflow) and calls `code.resume()` with the answer. Approvals can take minutes or days, so the journal has a format version.

**Idempotency.** A tool call that was allowed and completed never runs twice. The journal is the guarantee.

## Observability and benchmarks

Developers must see what the generated code did. Trust in the package depends on this.

**One journal, many views**

- Core emits typed events while a run happens: run started, compile rejected, tool requested, policy decided, tool completed, sandbox log, run finished. `onEvent` receives them live.
- The journal is the ordered list of those events. It is the trace, the audit log and the replay log at once, so they cannot disagree.
- Every run and every tool call has a stable id. The host can pass its own trace context, so lockgate spans nest under the app's trace.
- `@lockgate/otel` turns events into OpenTelemetry spans: one per run with the code as an attribute, one child per tool call with name, input, output size, duration and policy decision. Core has no OpenTelemetry dependency.
- Errors map back to the line in the code the model wrote.
- A console reporter for local development is another subscriber.

**What the model sees**

- The `code` tool's description and the generated `.d.ts` are plain strings on the tool. They can be printed, overridden and snapshot-tested.
- A result that was cut at the output limit says so (`truncated`), to the host and to the model.

**Benchmarks (in the repository)**

- Compare native tool calling and Code Mode on the same tasks: tokens, latency, success rate.
- Run across several models (Claude, GPT, Gemini, one open-weight model).
- Include tasks where Code Mode does not help (few simple tools), and publish those results too.

## Roadmap

Each milestone must be useful by itself. No dates yet.

1. **v0.1 — Smallest useful version.** MCP source and `defineTool` with Standard Schema, registry, `.d.ts` typegen, compiler, one `code` tool, QuickJS executor, executor conformance tests, allow/deny policy with named rules, event journal with a console reporter, AI SDK adapter, `RunError` with line and code excerpt. Goal: one real project uses it.
2. **v0.2 — Approvals.** `ask` decisions, suspend and resume by replaying the journal, default policy by `effects`, Anthropic SDK and OpenAI SDK adapters.
3. **v0.3 — More sandboxes and large APIs.** Subprocess/container and remote executors (E2B, Vercel Sandbox), `search` + `execute` mode, OpenAPI source.
4. **v0.4 — Developer experience.** OpenTelemetry exporter (`@lockgate/otel`), inferred output types, published benchmarks.
5. **v0.5 — Ecosystem.** Mastra adapter, Cloudflare executor, plugin API for third-party executors, a reference harness example (about 200 lines) built on the package.
6. **v1.0 — Stable format.** Freeze `ToolDescriptor` and the policy format. Publish them as a short RFC and ask 2–3 harness maintainers to review it.

## Risks and open questions

**Risks**

| Risk                                                    | Impact                          | Mitigation                                                                          |
| ------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------- |
| A sandbox escape or weak default                        | Loss of trust; the project ends | No `node:vm`; deny by default; threat model per executor; security review before v1 |
| Cloudflare, Vercel or Anthropic ship a portable version | Project becomes redundant       | Stay provider-neutral; wrap their executors as plugins                              |
| Models improve at native tool calling                   | Smaller benefit from Code Mode  | Publish benchmarks; keep `search` + `execute` for very large APIs                   |
| Poor types from MCP tools                               | More failed scripts             | Inferred output types; examples in doc comments; clear `RunError`                   |
| Replay breaks on non-deterministic code                 | Wrong results after resume      | Fixed seed and clock in the sandbox; detect divergence and fail loudly              |
| Maintenance load of many adapters                       | Burnout of a solo maintainer    | Few official adapters; a plugin API for the rest                                    |

**Open questions**

- [x] Scope: a component that other harnesses use. See [decision 0001](decisions/0001-component-not-harness.md).
- [ ] Who is the first user: product agents in SaaS apps, or coding CLIs?
- [ ] Which real project will use v0.1 first?
- [x] Name: `lockgate`, with packages under `@lockgate/*`.
- [x] License: Apache-2.0. See [decision 0004](decisions/0004-license.md).
- [ ] Do we accept ownership of sandbox security, or delegate it fully to remote providers?
- [x] Schema type: Standard Schema at the edge, JSON Schema inside. See [decision 0008](decisions/0008-standard-schema-in-json-schema-inside.md).
- [ ] Which library strips TypeScript types in the compiler? It must run outside Node too.

## Sources

- [Cloudflare — Code Mode: the better way to use MCP](https://blog.cloudflare.com/code-mode/)
- [Cloudflare — Code Mode: give agents an entire API in 1,000 tokens](https://blog.cloudflare.com/code-mode-mcp/)
- [Cloudflare Docs — Code Mode MCP patterns](https://developers.cloudflare.com/agents/model-context-protocol/codemode/)
- [Cloudflare Docs — Code Mode API reference](https://developers.cloudflare.com/agents/tools/codemode/api-reference/)
- [Anthropic — Code execution with MCP](https://www.anthropic.com/engineering/code-execution-with-mcp)
- [Anthropic — Advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use)
- [AHXP — proposed harness extension standard](https://github.com/danielgerlag/harness-ext-std)
