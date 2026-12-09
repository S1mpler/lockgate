import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), "../..");

/** Points an import of the published package at this package's sources, from a file in `src`. */
export function importingSources(source: string, sourcesDir = "."): string {
  return source.replace(
    /"@forceps\/lockgate(?:\/([\w-]+))?"/g,
    (_, entry: string | undefined) => `"${sourcesDir}/${entry ?? "index"}.js"`,
  );
}

/**
 * The type errors of files that exist only in memory, as if they were in this package's `src`.
 * `files` maps a file name to its source.
 */
export function typeErrorsOf(files: Record<string, string>): string[] {
  const config = ts.getParsedCommandLineOfConfigFile(
    join(PACKAGE_DIR, "tsconfig.json"),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  );
  if (config === undefined) throw new Error("Cannot read the package's tsconfig.json.");
  const sources = new Map(
    Object.entries(files).map(([name, source]) => [join(PACKAGE_DIR, "src", name), source]),
  );
  const options = {
    ...config.options,
    noEmit: true,
    composite: false,
    declaration: false,
    declarationMap: false,
    allowImportingTsExtensions: true,
  };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version) => {
    const source = sources.get(name);
    return source === undefined
      ? getSourceFile(name, version)
      : ts.createSourceFile(name, source, version, true);
  };
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => sources.has(name) || fileExists(name);
  const readFile = host.readFile.bind(host);
  host.readFile = (name) => sources.get(name) ?? readFile(name);
  const folders = new Set([...sources.keys()].map((name) => dirname(name)));
  const directoryExists = host.directoryExists?.bind(host);
  host.directoryExists = (name) => folders.has(name) || (directoryExists?.(name) ?? false);

  const program = ts.createProgram({ rootNames: [...sources.keys()], options, host });
  return [...sources.keys()].flatMap((file) =>
    ts
      .getPreEmitDiagnostics(program, program.getSourceFile(file))
      .map(
        (diagnostic) =>
          `${file.slice(PACKAGE_DIR.length + 1)}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`,
      ),
  );
}
