---
"@forceps/lockgate-core": minor
"@forceps/lockgate": minor
---

Policy rules without boilerplate: `allow`, `deny` and `ask` take a tool name, a namespace such as `"billing.*"`, `"*"` or a list, an optional `when` condition with the typed host context, and name themselves for the journal. `checkPolicy(policy, { tool, effects, context })` returns the decision and the rule that made it, without a sandbox, for tests. `formatJournal(journal)` prints a stored journal the way `consoleReporter` prints a live run.
