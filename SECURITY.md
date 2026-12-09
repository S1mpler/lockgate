# Security

lockgate runs code written by a language model. The sandbox (the executor) is
the security boundary. A weak default here would be the worst kind of bug in
this project.

## Rules every executor follows

- No network, file system or environment variables inside the sandbox by default.
  The only way out is the tool bridge.
- Secrets stay in the host. A tool's `invoke()` runs in the host, never in the
  sandbox.
- Every run has hard limits: time, memory, number of tool calls, output size,
  the size of one tool's output, and how much console output the journal keeps.
- Each pause for approval resumes once. A second resume of the same waiting
  call is refused, so an approved tool does not run twice.
- `node:vm` is not a security boundary. lockgate does not ship it as an executor.
- Every tool call passes the policy before it runs. A call that no rule matches
  is denied.
- Data-flow labels follow the whole run: once a labeled tool output reaches the
  script, every later call carries the label, whatever the script does with the
  data. Rules with `after` can refuse those calls. Labels are recorded in the
  journal and rebuilt from it on resume.
- A tool with no declared effect is treated as `write`. Effect hints from an MCP
  server count only when the host opts in for that server.
- Every executor declares its isolation level, network access and snapshot
  support as data, and every run records them in its journal.
- Every executor passes the conformance tests in `@forceps/lockgate-testkit`.
- The host's per-run context (session, tenant, user) reaches `invoke` and the
  policy only. It never enters the sandbox or the journal.

Each executor's documentation states its threat model in plain words.

## Reporting a vulnerability

Please do not open a public issue. Use
[GitHub private vulnerability reporting](https://github.com/S1mpler/lockgate/security/advisories/new).
You will get an answer within 7 days.

## Supported versions

Before 1.0, only the latest release gets security fixes.
