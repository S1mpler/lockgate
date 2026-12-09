import { typescript } from "@forceps/lockgate-compiler";
import {
  type CodeModeOptions,
  type CodeTool,
  codeMode as codeModeWithoutDefaults,
} from "@forceps/lockgate-core";

export type { TerminalApproveOptions } from "@forceps/lockgate-cli";
export { terminalApprove } from "@forceps/lockgate-cli";
export * from "@forceps/lockgate-core";

/** `codeMode` from `@forceps/lockgate-core`, with TypeScript as the default language. */
export function codeMode<HostContext = unknown>(
  options: CodeModeOptions<HostContext>,
): CodeTool<HostContext> {
  return codeModeWithoutDefaults({ compiler: typescript(), ...options });
}

export type { CodeToolOptions } from "./code-tool.js";
export { codeTool } from "./code-tool.js";
