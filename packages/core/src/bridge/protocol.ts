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
}
