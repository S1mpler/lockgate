import type { CodeTool } from "@forceps/lockgate-core";
import type { CliIo } from "./io.js";

/** Thrown for a mistake of the person at the terminal: the message says what to change. */
export class UsageError extends Error {}

/**
 * The code tool a host module exports: as `default` or as `code`,
 * either the tool itself or a function that returns it, possibly async.
 */
export async function loadCodeTool(io: CliIo, path: string): Promise<CodeTool> {
  const module = await importHostModule(io, path);
  const exported = module.default ?? module.code;
  const candidate = typeof exported === "function" ? await exported() : exported;
  if (isCodeTool(candidate)) return candidate;
  throw new UsageError(
    `${path} exports no code tool. Export the result of codeMode as "default" or "code", or a function that returns it:\n\n  export default codeMode({ registry, executor, policy });`,
  );
}

async function importHostModule(io: CliIo, path: string): Promise<Record<string, unknown>> {
  try {
    return await io.importModule(path);
  } catch (error) {
    if (!isUnknownFileExtension(error)) throw error;
    throw new UsageError(
      `This Node cannot import ${path}: it does not load TypeScript. Use Node 23.6 or later, or a loader:\n\n  npm install --save-dev tsx\n  NODE_OPTIONS="--import tsx" npx lockgate …`,
    );
  }
}

function isUnknownFileExtension(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ERR_UNKNOWN_FILE_EXTENSION"
  );
}

function isCodeTool(value: unknown): value is CodeTool {
  return (
    typeof value === "object" &&
    value !== null &&
    "execute" in value &&
    typeof value.execute === "function" &&
    "typings" in value &&
    typeof value.typings === "string"
  );
}
