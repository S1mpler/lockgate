/**
 * What a Next.js application needs in `next.config` to run lockgate on the server.
 * This module imports nothing, so the config file can load it.
 *
 * ```ts
 * import { lockgateServerPackages, lockgateTraceFiles } from "@forceps/lockgate/next";
 *
 * export default {
 *   serverExternalPackages: lockgateServerPackages,
 *   outputFileTracingIncludes: { "/api/chat": lockgateTraceFiles() },
 * };
 * ```
 */

/**
 * For `serverExternalPackages`: the packages Next.js must load from `node_modules` as they
 * are, not bundle. The sandbox is WebAssembly that its package finds next to its own files.
 */
export const lockgateServerPackages: string[] = [
  "@forceps/lockgate",
  "@forceps/lockgate-compiler",
  "@forceps/lockgate-executor-quickjs",
  "quickjs-emscripten",
];

const SANDBOX_WASM = "@jitl/quickjs-wasmfile-release-sync/dist/*.wasm";

/**
 * For `outputFileTracingIncludes`, under each route that runs the code tool: the files
 * the server reads by a path that file tracing cannot follow, as globs from the project root.
 * That is the WebAssembly of the QuickJS sandbox, for npm, Yarn and pnpm layouts.
 */
export function lockgateTraceFiles(): string[] {
  return [
    `./node_modules/${SANDBOX_WASM}`,
    `./node_modules/.pnpm/@jitl+quickjs-wasmfile-release-sync@*/node_modules/${SANDBOX_WASM}`,
  ];
}
