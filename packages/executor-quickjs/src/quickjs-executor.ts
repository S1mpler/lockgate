import type { Executor } from "@forceps/lockgate-core";
import { newQuickJSWASMModule } from "quickjs-emscripten";
import { SandboxRun } from "./sandbox-run.js";

/**
 * Runs scripts in QuickJS compiled to WebAssembly, inside the host's process.
 *
 * Every run gets a WebAssembly instance of its own, with its own memory.
 * The script has no network, no file system, no timers and no host objects:
 * its only way out is the tool bridge.
 *
 * The script runs on the host's thread. A script that computes for a long time
 * blocks the host until the time limit stops it.
 */
export function quickjs(): Executor {
  return {
    name: "quickjs",
    capabilities: { isolation: "wasm", network: "none", snapshot: false },
    async run(request) {
      const instanceForThisRun = await newQuickJSWASMModule();
      return new SandboxRun(instanceForThisRun, request).run();
    },
  };
}
