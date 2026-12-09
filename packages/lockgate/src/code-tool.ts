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
  /**
   * Receives what the host should fix after the tools load, such as tools that declare
   * no output. Defaults to `console.warn`. Pass `() => {}` to silence it.
   */
  onWarning?: (message: string) => void;
}

/**
 * The code tool in one call, for the common setup: it loads the tools, runs scripts in the
 * QuickJS sandbox, checks the model's TypeScript and applies the default policy.
 * Every default can be replaced, and every other option of `codeMode` passes through.
 */
export async function codeTool<HostContext = unknown>(
  options: CodeToolOptions<HostContext>,
): Promise<CodeTool<HostContext>> {
  const { tools, executor, policy, onWarning = warnOnConsole, ...rest } = options;
  const registry = await createRegistry(tools);
  const code = codeMode({
    compiler: typescript(),
    ...rest,
    registry,
    executor: executor ?? (await defaultExecutor()),
    policy: policy ?? defaultPolicy<HostContext>(),
  });
  const untyped = untypedToolsWarning(code.untypedTools, registry.list().length);
  if (untyped !== undefined) onWarning(untyped);
  return code;
}

const LISTED_NAMES = 10;

function untypedToolsWarning(untyped: readonly string[], toolCount: number): string | undefined {
  if (untyped.length === 0) return undefined;
  const shown = untyped.slice(0, LISTED_NAMES).join(", ");
  const more = untyped.length - LISTED_NAMES;
  const names = more > 0 ? `${shown} and ${more} more` : shown;
  return `${untyped.length} of ${toolCount} tools declare no output: ${names}. A script reads their result as "any", so the type check cannot catch a wrong property name and the model has no shape to go on. Give them an output schema.`;
}

function warnOnConsole(message: string): void {
  // biome-ignore lint/suspicious/noConsole: a warning the host has not chosen a place for
  console.warn(`[lockgate] ${message}`);
}

/** Loaded on first use, so a host with an executor of its own never loads QuickJS. */
async function defaultExecutor(): Promise<Executor> {
  const { quickjs } = await import("@forceps/lockgate-executor-quickjs");
  return quickjs();
}
