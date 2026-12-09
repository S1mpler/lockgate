# Showing results to the user

A script often produces something for the person, not for the model: a table of
200 rows, the points of a chart, a file. Returned from the script, it passes
through the model's context, costs tokens, hits `maxOutputBytes`, and the model
then repeats it in prose.

An artifact goes the other way. The script hands it to the host, the host
renders it, and the model gets only a note that it was shown.

## Declaring what a script can show

```ts
import { codeTool } from "@forceps/lockgate";
import { z } from "zod";

const code = await codeTool({
  tools,
  artifacts: {
    table: {
      description: "A table for the user. Use it for more than a few rows.",
      schema: z.object({
        columns: z.array(z.string()),
        rows: z.array(z.array(z.union([z.string(), z.number()]))),
      }),
    },
  },
});
```

The model reads the description and the type in its prompt, and a script calls
`codemode.show.table(...)`:

```ts
const positions = await codemode.fleet.listPositions({ area: "north-sea" });
await codemode.show.table({
  columns: ["Vessel", "Speed"],
  rows: positions.map((position) => [position.name, position.speed]),
});
return `Showed ${positions.length} positions.`;
```

The script is type-checked against the schema, and the value is validated
before the host gets it.

## Reading what a run showed

A completed run has `artifacts`, in the order the script showed them:

```ts
const run = await code.execute({ code: script });
if (run.status === "completed") {
  for (const artifact of run.artifacts) render(artifact.name, artifact.value);
}
```

With the AI SDK, [`runDetails`](/packages/adapter-ai-sdk#what-your-ui-gets)
puts them into the tool result, where a UI finds them. See the
[chat example](/guide/nextjs#a-chat-route-and-its-ui).

## What stays the same

Showing is a tool call to `show.<name>` with the effect `read`:

- The **policy** decides about it. The default policy allows it. A policy that
  lists the tools it allows must list `allow("show.*")`.
- The **journal** records it, so a stored run still says what the person saw.
- It counts toward `maxToolCalls`. It does not count toward `maxOutputBytes`,
  which is about what the model reads.

`show` is then a namespace of the code tool. A tool of yours named `show.…`
next to `artifacts` is refused when the code tool is built.

A failed run has no artifacts: nothing is rendered for a script that did not
finish.
