import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

type Content = CallToolResult["content"];

/**
 * What a script receives from an MCP tool call.
 * Structured content when the server sends it, otherwise the text, parsed if it is JSON.
 * A result the server marks as an error throws.
 */
export function outputOf(result: CallToolResult): unknown {
  if (result.isError) {
    throw new Error(textOf(result.content) ?? "The tool reported an error without a message.");
  }
  if (result.structuredContent !== undefined) return result.structuredContent;

  const text = textOf(result.content);
  return text === undefined ? result.content : parsedIfJson(text);
}

/** The text of a result that holds only text, joined by line breaks. */
function textOf(content: Content): string | undefined {
  const texts = content.flatMap((part) => (part.type === "text" ? [part.text] : []));
  const isOnlyText = texts.length === content.length && texts.length > 0;
  return isOnlyText ? texts.join("\n") : undefined;
}

function parsedIfJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
