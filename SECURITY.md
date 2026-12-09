# Security

lockgate runs code written by a language model. The sandbox (the executor) is
the security boundary. A weak default here would be the worst kind of bug in
this project.

## Rules every executor follows

- No network, file system or environment variables inside the sandbox by default.
  The only way out is the tool bridge.
- Secrets stay in the host. A tool's `invoke()` runs in the host, never in the
  sandbox.
- Every run has hard limits: time, memory, number of tool calls, output size.
- `node:vm` is not a security boundary. lockgate does not ship it as an executor.
- Every tool call passes the policy before it runs.

Each executor's documentation states its threat model in plain words.

## Reporting a vulnerability

Please do not open a public issue. Use
[GitHub private vulnerability reporting](https://github.com/S1mpler/lockgate/security/advisories/new).
You will get an answer within 7 days.

## Supported versions

Before 1.0, only the latest release gets security fixes.
