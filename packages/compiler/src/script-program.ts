import type { Diagnostic } from "@forceps/lockgate-core";
import ts from "typescript";
import { SANDBOX_GLOBALS } from "./sandbox-globals.js";
import { asFunction, SCRIPT_FILE } from "./script-file.js";

const API_FILE = "/codemode.d.ts";
const GLOBALS_FILE = "/sandbox-globals.d.ts";

const CHECKED: ts.CompilerOptions = {
  strict: true,
  noEmit: true,
  target: ts.ScriptTarget.ES2023,
  module: ts.ModuleKind.ESNext,
  lib: ["lib.es2023.d.ts"],
  types: [],
  skipLibCheck: true,
};

const PARSED_ONLY: ts.CompilerOptions = { ...CHECKED, noLib: true };

export interface ParsedScript {
  file: ts.SourceFile;
  syntaxErrors: Diagnostic[];
  /** Empty when type-checking is off. */
  typeErrors(): Diagnostic[];
}

/**
 * Parses and type-checks scripts with the TypeScript compiler, entirely in memory.
 * It keeps the standard library files and the last program between scripts,
 * which brings a check from about 100 ms down to a few.
 */
export class ScriptPrograms {
  private readonly diskHost = ts.createCompilerHost({});
  private readonly libraryFiles = new Map<string, ts.SourceFile | undefined>();
  private previous: ts.Program | undefined;

  constructor(private readonly typeCheck: boolean) {}

  parse(script: string, typings: string): ParsedScript {
    const sources = new Map([
      [SCRIPT_FILE, asFunction(script)],
      [API_FILE, typings],
      [GLOBALS_FILE, SANDBOX_GLOBALS],
    ]);
    const program = ts.createProgram({
      rootNames: [...sources.keys()],
      options: this.typeCheck ? CHECKED : PARSED_ONLY,
      host: this.hostFor(sources),
      ...(this.previous && { oldProgram: this.previous }),
    });
    this.previous = program;

    const file = program.getSourceFile(SCRIPT_FILE) as ts.SourceFile;
    return {
      file,
      syntaxErrors: program.getSyntacticDiagnostics(file).map(toDiagnostic),
      typeErrors: () =>
        this.typeCheck ? program.getSemanticDiagnostics(file).map(toDiagnostic) : [],
    };
  }

  private hostFor(sources: ReadonlyMap<string, string>): ts.CompilerHost {
    const { diskHost } = this;
    return {
      ...diskHost,
      fileExists: (name) => sources.has(name) || diskHost.fileExists(name),
      readFile: (name) => sources.get(name) ?? diskHost.readFile(name),
      writeFile: () => {},
      getSourceFile: (name, languageVersion) => {
        const source = sources.get(name);
        if (source === undefined) return this.libraryFile(name, languageVersion);
        const withParentNodes = true;
        return ts.createSourceFile(name, source, languageVersion, withParentNodes);
      },
    };
  }

  private libraryFile(
    name: string,
    languageVersion: ts.ScriptTarget | ts.CreateSourceFileOptions,
  ): ts.SourceFile | undefined {
    if (!this.libraryFiles.has(name)) {
      this.libraryFiles.set(name, this.diskHost.getSourceFile(name, languageVersion));
    }
    return this.libraryFiles.get(name);
  }
}

function toDiagnostic(diagnostic: ts.Diagnostic): Diagnostic {
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
  if (diagnostic.file === undefined || diagnostic.start === undefined) return { message };
  return {
    message,
    line: diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1,
  };
}
