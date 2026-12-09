# 0011. Host context per run

Status: accepted
Date: 2026-12-09

## Context

A real app scopes data to the signed-in user, and the model must not choose
whose data a tool reads. With the earlier sketch the only way was to build the
tools inside each request so `invoke` closed over the session. That rebuilds the
registry and the typings on every request and gives policy rules no access to
the user.

## Decision

- `execute` and `resume` take an optional `context` from the host.
- `CallContext.context` carries it to every `invoke` and every policy rule.
  It is typed through a generic, `CallContext<HostContext>`.
- The context stays in the host. It does not enter the sandbox, the tool
  typings, the model's view or the journal.
- Because the journal does not hold it, the host passes the context again when
  it resumes a suspended run.

## Consequences

- Tools and typings are built once per process, not once per request.
- Rules such as "a user can refund only their own charges" are possible.
- On resume the host decides which context applies. If the approver is not the
  original user, the host must pass the original user's context on purpose.
