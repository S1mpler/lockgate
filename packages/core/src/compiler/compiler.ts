export interface Diagnostic {
  message: string;
  /** 1-based line in the code the model wrote. */
  line?: number;
}

export type CompileResult =
  | { status: "ok"; javascript: string }
  | { status: "rejected"; diagnostics: Diagnostic[] };

/**
 * Turns the model's code into JavaScript before anything runs.
 *
 * The code is the body of an async function: it may use `await` and `return` at the top level.
 * The JavaScript must keep every statement on the line it had in the code,
 * so that a runtime error points at the line the model wrote.
 */
export interface Compiler {
  /** What the model is asked to write. */
  readonly language: "typescript" | "javascript";
  /**
   * How the typings a script is checked against may differ from those the model reads.
   * With `openEnums`, an input that lists string values also takes any `string`, so a script
   * may pass a variable. The tool then checks the value when it runs.
   */
  readonly checkedTypings?: { readonly openEnums: boolean };
  compile(code: string, typings: string): Promise<CompileResult>;
}

/** For hosts that ask the model for JavaScript. The typings then serve as documentation only. */
export function plainJavaScript(): Compiler {
  return {
    language: "javascript",
    compile: async (code) => ({ status: "ok", javascript: code }),
  };
}
