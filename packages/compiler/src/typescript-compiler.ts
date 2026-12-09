import type { CompileResult, Compiler, Diagnostic } from "@forceps/lockgate-core";
import { eraseTypes } from "./erase-types.js";
import { bodyOf } from "./script-file.js";
import { ScriptPrograms } from "./script-program.js";

export interface TypeScriptOptions {
  /**
   * Check the script against the tools' types before it runs. Defaults to true.
   * When false, types are only removed.
   */
  typeCheck?: boolean;
}

/**
 * Lets the model write TypeScript.
 *
 * A script with a type error never reaches the sandbox: the model gets the compiler's
 * message and the line. Types are removed by replacing them with spaces, so a runtime
 * error still points at the line the model wrote.
 */
export function typescript(options: TypeScriptOptions = {}): Compiler {
  const programs = new ScriptPrograms(options.typeCheck ?? true);

  return {
    language: "typescript",
    async compile(code, typings) {
      const script = programs.parse(code, typings);
      if (script.syntaxErrors.length > 0) return rejected(script.syntaxErrors);

      const { javascript, unsupported } = eraseTypes(script.file);
      const problems = [...unsupported, ...script.typeErrors()];
      if (problems.length > 0) return rejected(problems);

      return { status: "ok", javascript: bodyOf(javascript) };
    },
  };
}

function rejected(diagnostics: Diagnostic[]): CompileResult {
  const inReadingOrder = [...diagnostics].sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  return { status: "rejected", diagnostics: inReadingOrder };
}
