# 0028. Pins for MCP tools

Status: accepted
Date: 2026-12-09

## Context

An MCP server owns the text of its tools. It can change a tool after the host
reviewed it: a description that tells the model to send data somewhere, a wider
input schema, a `readOnlyHint` that is no longer true. This is called tool
poisoning, or a rug pull when the change comes after the review. The model reads
the new text the next time the tools load, and with `trustEffectHints` the policy
believes the new hint. Nothing told the host.

## Decision

- **A pin is a hash of what the model and the policy read.** SHA-256 over
  canonical JSON of the tool's name, title, description, input and output
  schemas, and annotations. Key order does not change it. `_meta`, icons and
  other fields are left out: they reach neither the model nor the policy.
- **The host takes pins with `source.pins()`** and passes them back as
  `pins`, by the tool's MCP name. They are plain JSON, so they live in a file
  next to the host's code and change in review like any other code.
- **Pins fail closed, per tool.** With `pins`, a tool loads only if its pin
  matches. A changed tool and a new tool with no pin do not load. Pins for
  tools the server no longer has only warn. Every case goes to `onWarning`
  with the tool's name and both hashes.
- **A bad tool is dropped, the server is not.** One changed description does
  not take the whole server down. A script that calls the dropped tool fails
  the type check, with the name in the error.
- **Without `pins` nothing changes.** Pinning is opt-in, like declared effects.

## Consequences

- A server that changes a tool needs a person to review it and update one
  line before the tool loads again.
- The check runs when the tools load. The tool list is read once (decision
  0015), so a change on the server reaches lockgate only in a new source, and
  that new source checks the pins.
- A pin does not cover what the tool does on the server. A server can keep the
  same text and change its behavior. Effects and the policy still apply.
- Loading happens outside a run, so pin warnings go to `onWarning`, not the
  journal.
