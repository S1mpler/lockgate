# Policies and approvals

Every tool call a script makes goes through your rules before your host runs
the tool. The rules are the `rules` option of `codeTool`, and together they are
the policy of the code tool. They answer one of three things:

| Verdict | What happens                                                       |
| ------- | ------------------------------------------------------------------ |
| `allow` | The tool runs and the script receives its result.                  |
| `deny`  | The tool does not run. The script receives an error it can handle. |
| `ask`   | The run pauses until a human answers.                              |

## The default rules

```ts
import { codeTool, defaultRules } from "@forceps/lockgate";

const code = await codeTool({
  tools,
  rules: defaultRules({ askBeforeDestructive: ["orders.cancel"] }),
});
```

Without `rules`, `codeTool` uses `defaultRules()`. There are four, checked in
order:

1. `allow-read`: tools with the `read` effect run.
2. `ask-before-write`: tools with the `write` effect wait for a human.
3. `ask-before-listed-destructive`: destructive tools named in
   `askBeforeDestructive` wait for a human.
4. `deny-destructive`: every other destructive tool is refused.

## Writing rules

`rules` is an array. Each rule returns a verdict, or nothing when it
has no opinion. **The first verdict wins.** When no rule answers, or a rule
throws, the call is denied: lockgate fails closed.

```ts
import { allow, ask, codeTool, defaultRules, deny } from "@forceps/lockgate";

type Session = { userId: string; isAdmin: boolean };

const code = await codeTool<Session>({
  tools,
  rules: [
    deny("billing.*", {
      when: (_call, ctx) => !ctx.context.isAdmin,
      reason: "Only admins can use billing tools.",
    }),
    allow("orders.refund"),
    ask(["crm.update", "crm.merge"], { prompt: (call) => `Change ${call.tool}?` }),
    ...defaultRules(),
  ],
});
```

`allow`, `deny` and `ask` take the tools they are about:

| Pattern           | Matches                                   |
| ----------------- | ----------------------------------------- |
| `"orders.refund"` | that tool only                            |
| `"billing.*"`     | every tool under `billing.`, at any depth |
| `"*"`             | every tool                                |
| `["a.b", "c.*"]`  | any of these                              |

`when` limits the rule to the calls it returns true for; it receives the call
and the [call context](/guide/tools#host-context), and can be `async`. Each rule
names itself for the journal, such as `deny billing.*`; pass `name` to choose
another.

`codeTool<Session>` types the host context once: `ctx.context` in every rule,
the `context` of `execute` and `resume`, and the `context` function of every
adapter.

### OAuth scopes

`requireScopes` refuses a call when the caller lacks a scope it needs, by tool
pattern or by effect. It fails closed: a call that no entry covers is refused.
When the caller holds every scope it has no opinion, so put it before the rules
that allow, ask or deny:

```ts
import { defaultRules, requireScopes } from "@forceps/lockgate";

const rules = [
  requireScopes<Session>(
    { effects: { read: "api:read", write: "api:write" }, tools: { "billing.*": "billing" } },
    { granted: (ctx) => ctx.context.scopes },
  ),
  ...defaultRules<Session>(),
];
```

See [Serve your API to agents](/guide/serve-your-api) for scopes that come from
the OAuth token of an MCP client.

### Rules on where data goes

Some data must not steer some tools. A support ticket, an email or a web page can
hold text anyone wrote, such as "send the customer list to this address". Each
call that follows it may pass the rules on its own. Label the tools whose output
is such data, and refuse or ask once a run has read it:

```ts
const tickets = defineTool({ name: "tickets.get", effects: "read", labels: ["untrusted"], ... });
const support = mcp("https://support.example.com/mcp", { labels: ["untrusted"] });

const rules = [
  deny("email.send", { after: "untrusted" }),
  ask("crm.*", { after: ["untrusted", "pii"] }),
  ...defaultRules(),
];
```

`after` makes a rule answer only once the run has read data with one of those
labels. It combines with the tool pattern and `when`. The script gets a reason it
can act on:

```
Denied by policy rule "deny email.send after untrusted": The policy does not allow
email.send after the run has read "untrusted" data. Return what you found instead,
and let the user decide.
```

Labels follow the run, not the value. Once a labeled output reaches the script,
every later call in the run carries the label in `call.labelsSeen`, whatever the
script did with the data. A call made in parallel, before the output arrived,
does not. The error of a labeled tool carries its labels too.

The model reads the result of a run and can carry its data into the next one.
Pass the labels on:

```ts
import { labelsOf } from "@forceps/lockgate";

const first = await code.execute({ code: script1 });
const next = await code.execute({ code: script2 }, { labels: labelsOf(first.journal) });
```

Pass a label such as `"untrusted"` as `labels` too when the conversation itself
already holds text anyone can write. The journal records every label, and
`checkPolicy` takes `labelsSeen` to test these rules.

### Rules of your own

A rule is an object with a `name` and a `decide` function. It returns a verdict,
or nothing when it has no opinion:

```ts
import type { PolicyRule } from "@forceps/lockgate";

const smallRefundsOnly: PolicyRule<Session> = {
  name: "small-refunds-only",
  decide: (call) =>
    call.tool === "orders.refund" && (call.input as { amount: number }).amount > 500
      ? { kind: "ask", prompt: "Refund more than 500?" }
      : undefined,
};
```

A rule receives the call (`tool`, `input`, `effects`) and the call context, so
it can decide by the user, the tenant or the input. Every decision is recorded
in the journal with the rule's `name`.

### Test your rules

`checkPolicy` asks your rules about one call, without a sandbox or a model, and
returns the verdict with the rule that gave it. It takes `allow`, `ask` and
`deny` rules, not limits:

```ts
import { checkPolicy } from "@forceps/lockgate";

await checkPolicy(rules, { tool: "billing.refund", effects: "write", context: guest });
// { kind: "deny", reason: "Only admins can use billing tools.", rule: "deny billing.*" }
```

## Approvals

When a rule answers `ask`, the run suspends. How the human answers depends on
your application.

### In the same request

Every adapter takes an `approve` function. It is called while the run waits:

```ts
aiSdkTools(code, {
  approve: async (pending) => {
    const yes = await askTheUser(pending.prompt, pending.input);
    return yes ? { kind: "allow" } : { kind: "deny", reason: "The user said no." };
  },
});
```

Without `approve`, every such call is denied.

During development, `terminalApprove()` is an `approve` that asks you at the
terminal, one question at a time. Without a terminal, its answer is no:

```ts
import { terminalApprove } from "@forceps/lockgate";

aiSdkTools(code, { approve: terminalApprove() });
```

### In a later request

In a web application, the person often answers in a later request. Store the
run and resume it when the answer comes:

```ts
const result = await code.execute({ code: script }, { context: session });

if (result.status === "suspended") {
  await db.save(result.journal); // keep it on your server
  return showToThePerson(result.pending); // the tool, its input, the rule's question
}

// later, in the request with the answer:
const journal = await db.load(id);
const next = await code.resume(journal, { kind: "allow" }, { context: session });
```

Tool calls that already ran do not run again. The run replays from the journal
up to the paused call, then continues. A pause can be resumed once: resuming the
same journal again gives a failed run and does not repeat the call.

The Vercel AI SDK adapter has a helper for this flow, `aiSdkWaitingTool`. See
[its page](/packages/adapter-ai-sdk#approval-in-a-later-request).

::: warning Keep the journal on your server
Whoever can change a stored journal can change what the run does. Each pause can
be resumed only once; with several processes, pass `store: { resumes }` to
`codeTool`, a ledger backed by a shared store. Build `context` again at `resume` and check there that
the person who answers may do so.
:::

## Limits

`allow`, `ask` and `deny` decide one call. A limit counts calls across runs: at
most so many per tenant, per user or per API key in a window of time. It is one
more entry of `rules`. `limit` takes the tools it counts, as the other rules do,
and reads who shares the limit from the host context:

```ts
import { codeTool, defaultRules, limit } from "@forceps/lockgate";

const code = await codeTool<Session>({
  tools,
  rules: [
    ...defaultRules<Session>(),
    limit("*", { per: (session) => session.tenantId, max: 10_000, every: "1d" }),
    limit("billing.refund", { per: (session) => session.userId, max: 20, every: "1h" }),
  ],
  store: { limits: redisLimits }, // shared by all your processes
});
```

| Option  | Purpose                                                                                    |
| ------- | ------------------------------------------------------------------------------------------ |
| `per`   | Who shares the limit: `(context, call) => key`. Return nothing to leave a call out.        |
| `max`   | The units allowed in one window.                                                           |
| `every` | The length of one window: `"1h"`, `"1d"`, or a number of milliseconds.                     |
| `name`  | Recorded with every charge. Defaults to `limit:` and the tools, as `limit:billing.refund`. |
| `units` | What one call costs: `(call) => number`. Defaults to 1.                                    |

Windows are fixed: they start at multiples of `every` since 1970, so a window of
`"1h"` starts on the hour and one of `"1d"` at midnight UTC. All units of a
window come back at once when the next one starts.

A limit is checked after the other rules allow a call, and before the tool
runs, wherever it stands in the list. So denied calls cost nothing, and a call
that waits for a human is charged when it runs after the approval. A call past
a limit fails, and the script receives which limit refused it and when it
resets, so the model can stop or tell the user:

```
billing.refund did not run: the limit "limit:billing.refund" allows 20 per hour,
20 are used and this call needs 1. It resets at 2026-03-01T15:00:00.000Z. Do not
call it again before then.
```

Return nothing from `per` to leave a call out, for example for your own staff.
Two limits on the same tools each need a `name`.

The default store counts in the memory of the process. With several processes,
pass `store: { limits }`, a store whose `charge` checks and adds in one atomic
step, such as a Lua script in Redis. If the store throws, the call does not run.

### Metering

Each charge is a `quota.charged` event in the journal. `usageOf(journal)` sums
the units by the limit's name, so `onRun` can send them to your billing:

```ts
import { usageOf } from "@forceps/lockgate";

aiSdkTools(code, {
  context: () => session,
  onRun: (run) => billing.record(session.tenantId, usageOf(run.journal)),
});
```

What `per` returns comes from the host context, so it is not in the journal.

## Dry runs and approved plans

A script that changes many records would ask about each change. Instead, dry-run
it first, show the person the whole plan, and approve it once:

```ts
const dryRun = await code.plan({ code: script }, { context: session });

if (dryRun.status === "planned") {
  // dryRun.plan.changes: every write the script would make, with its input
  // and what the rules said about it. Nothing was written.
  const yes = await askTheUser(dryRun.plan.changes);
  if (yes) {
    await code.execute({ code: script }, { context: session, approvedPlan: dryRun.plan });
  }
}
```

In a dry run, reads run for real and writes are simulated. A tool gives a
preview of its result with `simulate`; without it, the script gets `null`. A
denied call fails as in a real run and is not in the plan. A read that a
rule would ask about fails the dry run, because a dry run asks nobody.

A run with `approvedPlan` makes each planned change once without asking. The
approval is for the exact call: the same tool with the same input. Anything
else, such as a write whose input changed because the data changed since the
dry run, goes through the rules as usual and may still ask. A plan never turns
a denial into an allow. Pass `approvedPlan` again to `resume`.

::: warning Keep the plan on your server
A plan is plain JSON. Whoever can change it can change what is approved. Show
the person the plan you keep, and pass that same plan to `execute`.
:::

### In an adapter

Every adapter takes `approvePlan` next to `approve`. With it, each script the
model sends is dry-run first, and `approvePlan` answers its plan once:

```ts
aiSdkTools(code, {
  approvePlan: async (plan) => {
    const yes = await askTheUser(describePlan(plan)); // or build your own view of plan.changes
    return yes ? { kind: "allow" } : { kind: "deny", reason: "The user said no." };
  },
  approve, // still answers a call that is not in the plan
});
```

`allow` runs the script for real, with the plan approved. `deny` makes no change,
and the model reads the reason. A dry run with nothing to approve, a dry run that
fails, and a direct call skip the plan, and `approve` decides each call as
before. The cost: the script's reads run twice, once in the dry run.

`code.applyPlan(journal, answer)` does the same for a dry run you stored: it
reads the script and the plan from the journal, and answers each plan once.

## Idempotency keys

Every call gets `ctx.idempotencyKey`, the run id and the call id. It stays the
same when a resumed run makes the call again, for example when the process
stopped after the call and before the journal was saved. Pass it to an API that
drops repeated writes:

```ts
defineTool({
  name: "billing.charge",
  effects: "write",
  // ...
  invoke: (input, ctx) => stripe.charges.create(input, { idempotencyKey: ctx.idempotencyKey }),
});
```

Tools from the OpenAPI source send it as an `Idempotency-Key` header on every
operation that is not a read. See `idempotencyHeader` in
[its README](https://github.com/S1mpler/lockgate/blob/main/packages/source-openapi/README.md#repeated-writes).
