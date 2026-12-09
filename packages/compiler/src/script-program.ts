import type { Diagnostic } from "@forceps/lockgate-core";
import ts from "typescript";
import { withHint } from "./hints.js";
import { SANDBOX_GLOBALS } from "./sandbox-globals.js";
import { asFunction, SCRIPT_FILE } from "./script-file.js";
import { STANDARD_LIBRARY, STANDARD_LIBRARY_ENTRY } from "./standard-library.generated.js";

const API_FILE = "/codemode.d.ts";
const GLOBALS_FILE = "/sandbox-globals.d.ts";

const LIBRARY_FOLDER = "/lib";

/** How much the type check asks of a script. */
export type Strictness = "script" | "strict";

const STRICT: ts.CompilerOptions = {
  strict: true,
  noEmit: true,
  target: ts.ScriptTarget.ES2023,
  module: ts.ModuleKind.ESNext,
  lib: [STANDARD_LIBRARY_ENTRY],
  types: [],
  skipLibCheck: true,
};

const PARSED_ONLY: ts.CompilerOptions = { ...STRICT, noLib: true };

export interface ParsedScript {
  file: ts.SourceFile;
  syntaxErrors: Diagnostic[];
  /** Empty when type-checking is off. */
  typeErrors(): Diagnostic[];
}

/**
 * Parses and type-checks scripts with the TypeScript compiler, entirely in memory:
 * the standard library comes from this package, and nothing is read from disk.
 * It keeps the parsed library files and the last program between scripts,
 * which brings a check from about 100 ms down to a few.
 */
export class ScriptPrograms {
  private readonly libraryFiles = new Map<string, ts.SourceFile>();
  private previous: ts.Program | undefined;

  /** `strictness` is how the scripts are checked, or nothing to only parse them. */
  constructor(private readonly strictness: Strictness | undefined) {}

  parse(script: string, typings: string): ParsedScript {
    const sources = new Map([
      [SCRIPT_FILE, asFunction(script)],
      [API_FILE, typings],
      [GLOBALS_FILE, SANDBOX_GLOBALS],
    ]);
    const program = ts.createProgram({
      rootNames: [...sources.keys()],
      options: this.strictness === undefined ? PARSED_ONLY : STRICT,
      host: this.hostFor(sources),
      ...(this.previous && { oldProgram: this.previous }),
    });
    this.previous = program;

    const file = program.getSourceFile(SCRIPT_FILE) as ts.SourceFile;
    const { strictness } = this;
    return {
      file,
      syntaxErrors: program.getSyntacticDiagnostics(file).map(toDiagnostic),
      typeErrors: () =>
        strictness === undefined
          ? []
          : program
              .getSemanticDiagnostics(file)
              .filter((diagnostic) => strictness === "strict" || !isImplicitAny(diagnostic))
              .map(toDiagnostic)
              .map(withHint),
    };
  }

  private hostFor(sources: ReadonlyMap<string, string>): ts.CompilerHost {
    const textOf = (name: string) => sources.get(name) ?? STANDARD_LIBRARY[libraryNameOf(name)];
    return {
      fileExists: (name) => textOf(name) !== undefined,
      readFile: textOf,
      writeFile: () => {},
      getSourceFile: (name, languageVersion) => {
        const source = sources.get(name);
        if (source === undefined) return this.libraryFile(name, languageVersion);
        const withParentNodes = true;
        return ts.createSourceFile(name, source, languageVersion, withParentNodes);
      },
      getDefaultLibFileName: () => `${LIBRARY_FOLDER}/${STANDARD_LIBRARY_ENTRY}`,
      getDefaultLibLocation: () => LIBRARY_FOLDER,
      getCurrentDirectory: () => "/",
      getCanonicalFileName: (name) => name,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => "\n",
      directoryExists: () => true,
      getDirectories: () => [],
    };
  }

  private libraryFile(
    name: string,
    languageVersion: ts.ScriptTarget | ts.CreateSourceFileOptions,
  ): ts.SourceFile | undefined {
    const parsed = this.libraryFiles.get(name);
    if (parsed !== undefined) return parsed;
    const text = STANDARD_LIBRARY[libraryNameOf(name)];
    if (text === undefined) return undefined;
    const file = ts.createSourceFile(name, text, languageVersion);
    this.libraryFiles.set(name, file);
    return file;
  }
}

function libraryNameOf(path: string): string {
  return path.startsWith(`${LIBRARY_FOLDER}/`) ? path.slice(LIBRARY_FOLDER.length + 1) : "";
}

/**
 * A short script names few types, so a name without one is read as `any`, not refused.
 * The compiler option `noImplicitAny: false` would do the same, but under it an empty array
 * literal is `never[]`, and `const rows = []; rows.push(row)` would fail.
 */
function isImplicitAny(diagnostic: ts.Diagnostic): boolean {
  const isAboutMissingTypes = diagnostic.code >= 7000 && diagnostic.code < 8000;
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
  return isAboutMissingTypes && message.includes("implicitly");
}

function toDiagnostic(diagnostic: ts.Diagnostic): Diagnostic {
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
  if (diagnostic.file === undefined || diagnostic.start === undefined) return { message };
  return {
    message,
    line: diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1,
  };
}
