import type { Json } from "../json.js";
import type { CodeResult } from "./code-mode.js";

/**
 * What the model reads of a completed run: `modelValue` when a tool gave one with `forModel`,
 * the value otherwise. Adapters send this to the model and keep `value` for the host.
 */
export function modelValueOf(run: CodeResult & { status: "completed" }): Json {
  return run.modelValue === undefined ? run.value : run.modelValue;
}
