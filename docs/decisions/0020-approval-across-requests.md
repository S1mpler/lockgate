# 0020. Approval across requests: a waiting call is plain JSON

Status: accepted
Date: 2026-12-09

## Context

`runToEnd` keeps a run in memory while `approve` waits for an answer. A web
application cannot do that: the request that started the run ends, and the
person answers minutes later, in another request, often on another server.
Core could already resume from a journal. The adapters could not stop.

## Decision

- **Core has `startCall` and `resumeCall`.** `startCall` runs a script until it
  finishes or reaches a tool call that needs a person. `resumeCall` continues
  with the answer. Both return `done` with the finished run, or `waiting`.
- **A `WaitingCall` is plain JSON:** the framework's call id, the pending tool
  call, and the journal. The host stores it where it likes. lockgate has no
  store of its own.
- **Resume builds everything again.** The later request makes a new code tool
  and a new sandbox. The script replays from the journal, so tools that already
  ran do not run again. A journal of another script or another format version
  is refused, as before.
- **One answer per resume.** A script with two calls that need a person stops
  twice.
- **Adapters add `start` and `resume` next to `handle`.** They return the
  framework's own result when done. `approve` is not used on this path.
- **The AI SDK adapter has `aiSdkWaitingTool`.** The SDK runs the loop, so the
  tool returns a marker, a stop condition ends the loop, and `resume` puts the
  real result into the messages. The model sees a short text while the call
  waits, never the journal.
- **The MCP adapter does not change.** An MCP tool call is one request. The
  person at the client answers through elicitation.

## Consequences

- The host must keep the `WaitingCall` on the server. Whoever can change the
  journal can change what the run does. lockgate does not sign it.
- Resuming the same stored copy twice runs the approved tool twice. The host
  must take the stored call out of its store when it resumes.
- The host context is built again at resume. Checking that the person who
  answers may do so is the host's work.
- The Anthropic tool runner cannot stop in the middle, so this needs a loop of
  the host's own.
- The AI SDK's `toolApproval` is a different thing: it asks before a tool runs,
  not about one call inside a script.
