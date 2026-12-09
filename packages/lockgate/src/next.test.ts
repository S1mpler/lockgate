import { existsSync, globSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import packageJson from "../package.json" with { type: "json" };
import { lockgateServerPackages, lockgateTraceFiles } from "./next.js";

describe("the Next.js configuration", () => {
  it("names only packages this package installs", () => {
    const installed = ["@forceps/lockgate", ...Object.keys(packageJson.dependencies)];
    const viaTheExecutor = ["quickjs-emscripten"];

    for (const name of lockgateServerPackages) {
      expect([...installed, ...viaTheExecutor]).toContain(name);
    }
  });

  it("traces the WebAssembly file the installed sandbox loads", () => {
    const fromTheExecutor = createRequire(
      createRequire(import.meta.url).resolve("@forceps/lockgate-executor-quickjs"),
    );
    const variant = dirname(
      fromTheExecutor.resolve("@jitl/quickjs-wasmfile-release-sync/package.json", {
        paths: [dirname(fromTheExecutor.resolve("quickjs-emscripten"))],
      }),
    );

    expect(lockgateTraceFiles().every((glob) => glob.endsWith("/dist/*.wasm"))).toBe(true);
    expect(globSync(join(variant, "dist/*.wasm")).some((file) => existsSync(file))).toBe(true);
  });
});
