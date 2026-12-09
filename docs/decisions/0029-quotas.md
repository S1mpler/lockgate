# 0029. Quotas across runs, and metering from the journal

Status: accepted
Date: 2026-12-09

## Context

A SaaS application runs one agent for many tenants. Policy rules already decide
by tenant or role through `when` and the host context, but each rule sees one
call. Nothing limited how much a tenant or a user could do across runs: 10,000
calls a day per tenant, 20 refunds an hour per user. `RunLimits.maxToolCalls`
counts the calls of one run only. Hosts also had no record of usage to bill by.

## Decision

- **`codeMode({ quotas, quotaStore })`.** A `Quota` is plain data: a name, the
  tools it counts (`"*"` by default), a `key` read from the call and the host
  context, `max` units per `windowMs`, and an optional `units` per call.
  A `key` that returns nothing leaves the call out.
- **Quotas are not policy rules.** A rule gives a verdict and must not change
  state. A quota is checked after the policy allows the call, or after a human
  approves it, and right before the tool runs. Denied calls cost nothing, and a
  call that waits for a human is charged once, when it runs.
- **A refused call fails with `tool.failed`.** The script gets which quota
  refused, its limit, the use, and when the window resets, so the model can stop
  or tell the user. `tool.failed` already replays, so a resumed run gives the
  same answer.
- **Two new events, `quota.charged` and `quota.exceeded`.** They hold the quota's
  name, the units, the use, the max and when the window resets, but not the key:
  it comes from the host context, which never enters the journal.
  `usageOf(journal)` sums the charged units by quota for billing.
- **The store does the counting.** `QuotaStore.charge` checks and adds in one
  atomic step and refuses without adding. The default store keeps fixed windows
  in the process's memory and is shared by every code tool in the process, as
  the resume ledger is. Hosts with several processes pass a shared store.
- **Fail closed.** If `key`, `units` or the store throws, the call does not run.
  Invalid quotas (no name, two with one name, a window of 0, a bad tool pattern)
  throw when `codeMode` is built.
- **The journal format stays at version 1.** The events are new types, and
  replay ignores types it does not answer from.

## Consequences

- When a call is counted by several quotas and a later one refuses, the earlier
  charges stay. Undoing them would need a store with transactions.
- Fixed windows let a burst of up to twice `max` straddle a window's end. A
  host that needs a sliding window or a token bucket writes its own store.
- Readers that switch on every event type, such as the CLI page and the
  OpenTelemetry listener, handle the two new types.
