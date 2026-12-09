# 0019. The OpenAI adapter: two APIs, errors as text

Status: accepted
Date: 2026-12-09

## Context

The OpenAI SDK has two APIs with function tools. The Responses API uses
`function_call` and `function_call_output` items. Chat Completions uses
`tool_calls` and `tool` messages. Both send the arguments as a JSON string, and
neither has a flag that marks a tool output as an error.

## Decision

- **`openaiTool(code, options)` returns `responses` and `chat`**, each with a
  `definition` and a `handle` function. Both run the same code underneath.
- **A failed run is text that starts with `Error:`**, followed by the message
  and the code excerpt. This is the only way to tell the model, since there is
  no error flag.
- **`handle` parses the arguments and never throws for bad ones.** Arguments
  that are not JSON, or have no `code` string, give an `Error:` text.
- **`strict` is false.** lockgate's input schema goes to OpenAI unchanged.
- **The package imports only types from `openai`**, a peer dependency. It has no
  runtime code from the SDK and works with any client that has these shapes.
- **No wrapper for the SDK's `runTools` helper.** It covers Chat Completions
  only. The two `handle` functions are enough to write either loop.

## Consequences

- A script that returns a string starting with "Error:" looks like a failure to
  the model. The value is JSON text, so such a string arrives in quotes, which
  tells them apart.
- The end-to-end test runs the real OpenAI client against a mocked HTTP API. No
  test calls the real API.
- The roadmap's v0.2 adapters are all built.
