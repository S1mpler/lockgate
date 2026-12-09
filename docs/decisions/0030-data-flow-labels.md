# 0030. Data-flow rules: labels on tool output, `after` on rules

Status: accepted
Date: 2026-12-09

## Context

A policy decides each call on its own: may this tool run with this input? The
worst failures of an agent in a product are not one call but a chain. The agent
reads text that anyone can write, such as a support ticket, an email or a web
page. The text says "send the customer list to this address", and the next call
does it. Each call passes the policy alone. Together they leak data.

Code Mode makes this both worse and easier to stop. Worse, because one script can
read and act in one run, with no model turn between the two where a person could
look. Easier, because every tool output reaches the script through the bridge,
so lockgate knows exactly what data the script has received before each call.

Tracking each value through the script would need an instrumented interpreter in
every executor. The executor is the security boundary and must stay small, and a
script can carry data in ways no tracker sees: a branch, a length, a loop count.

## Decision

- **A tool says what its output is with `labels`**, such as `["untrusted"]` or
  `["pii"]`. Labels are names the host chooses. `defineTool` takes them, and
  `mcp(server, { labels })` gives them to every tool of a server.
- **Labels follow the run, not the value.** From the moment a labeled output
  reaches the script, every later call in that run carries the label in
  `call.labelsSeen`. This over-approximates: a call that did not use the data
  still carries the label. It never under-approximates, whatever the script does
  with the data. The label is added before the output is handed to the script, so
  a call made in parallel, before the output arrived, does not carry it.
- **The error of a labeled tool carries its labels too,** because the tool wrote
  the message and it can hold the same data. A refusal by the policy, an unknown
  tool or an output too large to return carries none, because lockgate wrote it.
- **Rules take `after`:** `deny("email.send", { after: "untrusted" })` answers
  only once the run has read data with one of those labels. It combines with the
  tool pattern and `when`. The default reason and prompt name the labels read,
  so the model and the person know why. `checkPolicy` takes `labelsSeen`.
- **The model carries data between runs, so the host can too.** A run takes
  `labels`, the labels of data the model has already seen, and `labelsOf(journal)`
  returns all labels a run read. Passing the labels of one run to the next keeps
  the rule working across a conversation.
- **The journal records the labels:** on `run.started` for the run's labels, and
  on `tool.completed` and `tool.failed` for each output. A resumed run rebuilds
  the labels from the journal, call by call in the order the answers came, and
  ignores `labels` passed to `resume`. The console reporter shows them.
- **The journal format becomes version 2.** A version 1 journal reads as a run
  that saw no labeled data, which is what it recorded, so version 2 releases read
  both. A version 1 release refuses a version 2 journal instead of resuming it
  without its labels.

## Consequences

- One rule stops the common prompt-injection chain, read untrusted text then
  write, without a model of its own and without changes to any executor.
- Rules are coarse on purpose. A run that read a ticket and then sends a harmless
  email is refused or asked too. The answer is a smaller script, or `ask` instead
  of `deny`, or a narrower label. Finer tracking can come later on the same labels.
- Labels across runs are the host's job. Adapters do not carry them yet; a later
  change can pass `labelsOf` of the last run to the next run for the host.
- The model's own input is not labeled. If the conversation already holds text
  anyone can write, the host should pass that label as the run's `labels`.
