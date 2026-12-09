import { typescript } from "@lockgate/compiler";
import {
  type CodeModeOptions,
  type CodeTool,
  codeMode as codeModeWithoutDefaults,
} from "@lockgate/core";

export * from "@lockgate/core";

/** `codeMode` from `@lockgate/core`, with TypeScript as the default language. */
export function codeMode(options: CodeModeOptions): CodeTool {
  return codeModeWithoutDefaults({ compiler: typescript(), ...options });
}
