import { typescript } from "@forceps/lockgate-compiler";
import {
  type CodeModeOptions,
  type CodeTool,
  codeMode as codeModeWithoutDefaults,
} from "@forceps/lockgate-core";

export * from "@forceps/lockgate-core";

/** `codeMode` from `@forceps/lockgate-core`, with TypeScript as the default language. */
export function codeMode(options: CodeModeOptions): CodeTool {
  return codeModeWithoutDefaults({ compiler: typescript(), ...options });
}
