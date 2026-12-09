# Policies and approvals

Every tool call a script makes goes through your policy before your host runs
the tool. The policy answers one of three things:

| Verdict | What happens                                                       |
| ------- | ------------------------------------------------------------------ |
| `allow` | The tool runs and the script receives its result.                  |
| `deny`  | The tool does not run. The script receives an error it can handle. |
| `ask`   | The run pauses until a human answers.                              |

## The default policy

```ts
import { defaultPolicy } from "@forceps/lockgate";

const policy = defaultPolicy({ askBeforeDestructive: ["orders.cancel"] });
```

It has four rules, checked in order:

1. `allow-read`: tools with the `read` effect run.
2. `ask-before-write`: tools with the `write` effect wait for a human.
3. `ask-before-listed-destructive`: destructive tools named in
   `askBeforeDestructive` wait for a human.
4. `deny-destructive`: every other destructive tool is refused.

## Writing rules

A policy is an array of rules. Each rule returns a verdict, or nothing when it
has no opinion. **The first verdict wins.** When no rule answers, or a rule
throws, the call is denied: lockgate fails closed.

```ts
import { defaultPolicy, type Policy } from "@forceps/lockgate";

type Session = { userId: string; isAdmin: boolean };

const policy: Policy = [
  {
    name: "admins-only-for-billing",
    decide: (call, ctx) =>
      call.tool.startsWith("billing.") && !(ctx.context as Session).isAdmin
        ? { kind: "deny", reason: "Only admins can use billing tools." }
        : undefined,
  },
  {
    name: "support-may-refund",
    decide: (call) => (call.tool === "orders.refund" ? { kind: "allow" } : undefined),
  },
  ...defaultPolicy(),
];
```

A rule receives the call (`tool`, `input`, `effects`) and the
[call context](/guide/tools#host-context), so it can decide by the user, the
tenant or the input. A rule can be `async`.

Every decision is recorded in the journal with the rule's `name`.

## Approvals

When a rule answers `ask`, the run suspends. How the human answers depends on
your application.

### In the same request

Every adapter takes an `approve` function. It is called while the run waits:

```ts
aiSdkTool(code, {
  approve: async (pending) => {
    const yes = await askTheUser(pending.prompt, pending.input);
    return yes ? { kind: "allow" } : { kind: "deny", reason: "The user said no." };
  },
});
```

Without `approve`, every such call is denied.

### In a later request

In a web application, the person often answers in a later request. Store the
run and resume it when the answer comes:

```ts
const result = await code.execute({ code: script }, { context: session });

if (result.status === "suspended") {
  await db.save(result.journal); // keep it on your server
  return showToThePerson(result.pending); // the tool, its input, the policy's question
}

// later, in the request with the answer:
const journal = await db.load(id);
const next = await code.resume(journal, { kind: "allow" }, { context: session });
```

Tool calls that already ran do not run again. The run replays from the journal
up to the paused call, then continues.

The Vercel AI SDK adapter has a helper for this flow, `aiSdkWaitingTool`. See
[its page](/packages/adapter-ai-sdk#approval-in-a-later-request).

::: warning Keep the journal on your server
Whoever can change a stored journal can change what the run does. Each pause can
be resumed only once; with several processes, pass `codeMode({ resumes })`
backed by a shared store. Build `context` again at `resume` and check there that
the person who answers may do so.
:::
