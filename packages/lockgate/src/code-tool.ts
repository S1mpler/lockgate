import { typescript } from "@forceps/lockgate-compiler";
import {
  type CodeModeOptions,
  type CodeTool,
  codeMode,
  createRegistry,
  defaultPolicy,
  type Executor,
  type Policy,
  type ToolDescriptor,
  type ToolSource,
} from "@forceps/lockgate-core";

/** The options of `codeMode`, with the tools in place of a registry and the common setup as defaults. */
export interface CodeToolOptions<HostContext = unknown>
  extends Omit<CodeModeOptions<HostContext>, "registry" | "executor" | "policy"> {
  /** The tools scripts may call: tools from `defineTool`, and sources such as `mcp(...)`. */
  tools: Array<ToolSource | ToolDescriptor>;
  /** The sandbox that runs the model's script. Defaults to `quickjs()`. */
  executor?: Executor;
  /** Decides about every tool call. Defaults to `defaultPolicy()`: reads run, writes ask, destructive tools are refused. */
  policy?: Policy<HostContext>;
}

/**
 * The code tool in one call, for the common setup: it loads the tools, runs scripts in the
 * QuickJS sandbox, checks the model's TypeScript and applies the default policy.
 * Every default can be replaced, and every other option of `codeMode` passes through.
 */
export async function codeTool<HostContext = unknown>(
  options: CodeToolOptions<HostContext>,
): Promise<CodeTool<HostContext>> {
  const { tools, executor, policy, ...rest } = options;
  return codeMode({
    compiler: typescript(),
    ...rest,
    registry: await createRegistry(tools),
    executor: executor ?? (await defaultExecutor()),
    policy: policy ?? defaultPolicy<HostContext>(),
  });
}

/** Loaded on first use, so a host with an executor of its own never loads QuickJS. */
async function defaultExecutor(): Promise<Executor> {
  const { quickjs } = await import("@forceps/lockgate-executor-quickjs");
  return quickjs();
}
