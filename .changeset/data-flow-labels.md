---
"@forceps/lockgate-core": minor
"@forceps/lockgate-source-mcp": minor
"@forceps/lockgate-cli": minor
"@forceps/lockgate": minor
---

Data-flow rules. A tool labels its output with `labels`, such as `["untrusted"]`, and `mcp(server, { labels })` labels every tool of a server. Once a run has read labeled data, every later call carries the label in `call.labelsSeen`, and `allow`, `deny` and `ask` take `after` to answer only then: `deny("email.send", { after: "untrusted" })`. A run takes `labels` for data the model saw before it, and `labelsOf(journal)` returns the labels a run read, to carry into the next run. The journal records the labels and is now format version 2; version 1 journals still read.
