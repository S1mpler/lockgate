import { type Artifact, type FinishedRun, type Json, toolsCalledIn } from "@forceps/lockgate-core";

export type CompletedRun = Extract<FinishedRun, { status: "completed" }>;

/**
 * What a tool returns to your code and your UI, and what the model reads of that.
 * The AI SDK stores the output in the conversation and asks for the model's reading again in
 * later requests, when it converts the messages. So `forModel` gets only the output:
 * put into the output whatever it needs.
 */
export interface OutputShape<Output> {
  /** The output of a completed run. A failed run throws and has no output. */
  of(run: CompletedRun): Output;
  forModel(output: Output): Json;
}

/** A run as a UI wants it: the result, how it came about and what to render. */
export interface RunDetails {
  /** What the script returned, or the whole output of a tool called directly. */
  result: Json;
  /** What the model reads in place of `result`, when a tool called directly has a `forModel`. */
  modelResult?: Json;
  /** The names of the tools the run called, each once, in the order of their first call. */
  tools: string[];
  /** What the script showed with `codemode.show`, for the UI to render. */
  artifacts: Artifact[];
}

/**
 * An `output` for `aiSdkTools` that keeps the details of each run for the UI:
 * `aiSdkTools(code, { output: runDetails })`. The model reads the result alone.
 */
export const runDetails: OutputShape<RunDetails> = {
  of: (run) => ({
    result: run.value,
    ...(run.modelValue !== undefined && { modelResult: run.modelValue }),
    tools: toolsCalledIn(run.journal),
    artifacts: run.artifacts,
  }),
  forModel: (details) => (details.modelResult === undefined ? details.result : details.modelResult),
};
