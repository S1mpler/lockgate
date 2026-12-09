import type { Effects, EffectsSource } from "../descriptor/descriptor.js";
import type { Json } from "../json.js";

/**
 * The name of the one host function an executor installs in its sandbox:
 * `(tool: string, input: Json) => Promise<Json>`.
 * It resolves on "ok" and rejects with an `Error` on "error".
 * On "suspend" it never settles: the executor stops the script instead.
 */
export const BRIDGE_FUNCTION_NAME = "__lockgate_call__";

/** What crosses the sandbox boundary. Plain JSON, so any transport can carry it. */
export interface BridgeRequest {
  tool: string;
  input: Json;
}

export type BridgeResponse =
  | { status: "ok"; output: Json }
  | { status: "error"; message: string }
  | { status: "suspend" };

export type Bridge = (request: BridgeRequest) => Promise<BridgeResponse>;

/** A tool call as policy rules and the journal see it. */
export interface ToolCall {
  callId: string;
  tool: string;
  input: Json;
  effects: Effects;
  effectsSource: EffectsSource;
  /**
   * The labels of all data the run had read before this call, sorted: from the outputs of
   * earlier calls and from the host's `labels` for the run. The script may have built the
   * input from any of it, so a rule can treat the input as carrying every one of these labels.
   */
  labelsSeen: readonly string[];
}
