import { getEncoding } from "js-tiktoken";

const encoding = getEncoding("o200k_base");

export function tokens(text: string): number {
  return encoding.encode(text).length;
}

/** What the model writes in one turn, and what the tools send back before the next. */
export interface Exchange {
  call: string;
  results: string;
}

export interface Cost {
  turns: number;
  inputTokens: number;
  outputTokens: number;
}

/**
 * The cost of a conversation: every turn sends the tool definitions, the question and
 * everything so far again. The model's last turn, the answer, is the same in both modes
 * and left out. So are prompt caching and the system prompt of the host.
 */
export function costOf(definitions: string, question: string, exchanges: Exchange[]): Cost {
  let context = tokens(definitions) + tokens(question);
  let inputTokens = 0;
  let outputTokens = 0;
  for (const { call, results } of exchanges) {
    inputTokens += context;
    outputTokens += tokens(call);
    context += tokens(call) + tokens(results);
  }
  inputTokens += context;
  return { turns: exchanges.length + 1, inputTokens, outputTokens };
}
