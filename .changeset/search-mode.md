---
"@forceps/lockgate-core": minor
"@forceps/lockgate": minor
---

Search mode for large APIs: `codeMode({ api: "search" })` shows the model only the namespaces and `codemode.searchTools({ query })`, which returns the `.d.ts` of the matching tools. The type check still sees every tool. The search is recorded in the journal and decided by the policy as a read.

`ApiDescription`, the input of a custom `describe`, now has `kind: "full"` or `kind: "search"`.
