import { type TypeScriptOptions, typescript } from "@forceps/lockgate-compiler";
import {
  type CodeModeOptions,
  type CodeTool,
  type Compiler,
  codeMode,
  createRegistry,
  defaultRules,
  type Executor,
  type Rule,
  type SandboxLimits,
  type ToolDescriptor,
  type ToolSource,
} from "@forceps/lockgate-core";

/**
 * How the model's script is checked before it runs.
 * `"script"`, the default, is TypeScript checked the way a model writes a short script.
 * `"strict"` is TypeScript's strict mode with the inputs exactly as the schemas say.
 * `"off"` removes the types without checking them. A compiler of your own also goes here,
 * such as `plainJavaScript()`.
 */
export type Check = "script" | "strict" | "off" | Compiler;

export interface CodeToolOptions<HostContext = unknown>
  extends Pick<CodeModeOptions<HostContext>, "show" | "prompt" | "store" | "watch"> {
  /** What a script can call: tools from `defineTool`, and sources such as `mcp(...)`. */
  tools: Array<ToolSource | ToolDescriptor>;
  /**
   * What a script may do: `allow`, `ask`, `deny` and `limit`. Defaults to `defaultRules()`:
   * reads run, writes ask a person, destructive tools are refused.
   */
  rules?: Rule<HostContext>[];
  /** Where scripts run, and the limits of every run. The executor defaults to `quickjs()`. */
  sandbox?: SandboxLimits & { executor?: Executor };
  /** How the model's script is checked before it runs. Defaults to `"script"`. */
  check?: Check;
  /**
   * Receives what the host should fix after the tools load, such as tools that declare
   * no output. Defaults to `console.warn`. Pass `() => {}` to silence it.
   */
  onWarning?: (message: string) => void;
}

/**
 * The code tool in one call: it loads the tools, runs scripts in the QuickJS sandbox,
 * checks the model's TypeScript and applies the default rules. Every default can be replaced.
 */
export async function codeTool<HostContext = unknown>(
  options: CodeToolOptions<HostContext>,
): Promise<CodeTool<HostContext>> {
  const { tools, rules, sandbox = {}, check = "script", onWarning = warnOnConsole } = options;
  const registry = await createRegistry(tools);
  const code = codeMode({
    registry,
    rules: rules ?? defaultRules<HostContext>(),
    sandbox: { ...sandbox, executor: sandbox.executor ?? (await defaultExecutor()) },
    compiler: compilerFor(check),
    ...(options.show && { show: options.show }),
    ...(options.prompt && { prompt: options.prompt }),
    ...(options.store && { store: options.store }),
    ...(options.watch && { watch: options.watch }),
  });
  const untyped = untypedToolsWarning(code.untypedTools, registry.list().length);
  if (untyped !== undefined) onWarning(untyped);
  return code;
}

const CHECKS: Record<"script" | "strict" | "off", TypeScriptOptions> = {
  script: { strictness: "script" },
  strict: { strictness: "strict" },
  off: { typeCheck: false },
};

function compilerFor(check: Check): Compiler {
  return typeof check === "string" ? typescript(CHECKS[check]) : check;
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
