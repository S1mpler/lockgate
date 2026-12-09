<a href="README.md">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/brand/svg/lockgate-mark-white.svg">
    <img src="../assets/brand/svg/lockgate-mark-black.svg" alt="lockgate" width="40">
  </picture>
</a>

# Benchmarks

How many tokens and model turns a task costs with classic tool calling and with
lockgate. Run them yourself:

```sh
pnpm bench
```

## Method

The tools and the scripts run for real. The model does not: each task has a
perfect agent written out in [`benchmarks/tasks.ts`](../benchmarks/tasks.ts),
once as tool calls and once as a script. The numbers count what that agent would
send and receive, so they show the cost of the method, not the skill of a model.

- **Classic tool calling** gets its best case. The agent makes every independent
  call of a step in one turn, for example 60 `listInvoices` calls at once.
- **Every turn sends everything again:** the tool definitions, the question, and
  all calls and results so far. The model's last turn, the answer, is the same in
  both modes and is left out.
- **Tokens are counted with `o200k_base`** from `js-tiktoken`. Other models'
  tokenizers count differently, but the ratios stay close.
- **Prompt caching is not modelled.** It makes repeated tokens cheaper, not
  fewer: the model still reads them, and the context window still fills.
- **The data:** 60 customers with 3 to 6 invoices each, from a fixed seed.
- **The large API** adds six areas with five operations on each of 31 entities to
  the 3 billing tools: 158 tools. The tasks only need the billing tools.

## Results

### 3 tools

| Task                                   | Mode                 | Model turns | Input tokens | vs classic | Output tokens |
| -------------------------------------- | -------------------- | ----------: | -----------: | ---------: | ------------: |
| Look up one customer's invoices        | Classic tool calling |           2 |          438 |            |            18 |
| Look up one customer's invoices        | lockgate             |           2 |          923 |      +111% |            27 |
| Remind customers with overdue invoices | Classic tool calling |           4 |       27,601 |            |         1,901 |
| Remind customers with overdue invoices | lockgate             |           2 |        1,236 |       -96% |           183 |
| Paid revenue per month                 | Classic tool calling |           3 |       14,036 |            |           975 |
| Paid revenue per month                 | lockgate             |           2 |          993 |       -93% |           138 |

### 158 tools

| Task                                   | Mode                  | Model turns | Input tokens | vs classic | Output tokens |
| -------------------------------------- | --------------------- | ----------: | -----------: | ---------: | ------------: |
| Look up one customer's invoices        | Classic tool calling  |           2 |       19,576 |            |            18 |
| Look up one customer's invoices        | lockgate              |           2 |       32,507 |       +66% |            27 |
| Look up one customer's invoices        | lockgate, search mode |           3 |        1,641 |       -92% |            51 |
| Remind customers with overdue invoices | Classic tool calling  |           4 |       65,877 |            |         1,901 |
| Remind customers with overdue invoices | lockgate              |           2 |       32,820 |       -50% |           183 |
| Remind customers with overdue invoices | lockgate, search mode |           3 |        2,064 |       -97% |           208 |
| Paid revenue per month                 | Classic tool calling  |           3 |       42,743 |            |           975 |
| Paid revenue per month                 | lockgate              |           2 |       32,577 |       -24% |           138 |
| Paid revenue per month                 | lockgate, search mode |           3 |        1,810 |       -96% |           162 |

## What the numbers say

- **Tasks with many calls or much data save 90% and more.** The tool results stay
  in the sandbox, and only the answer comes back. Classic tool calling sends the
  invoices of 60 customers through the model's context, and then again on every
  turn after.
- **A single lookup costs more.** One call with a small result gains nothing from
  a script, and the code tool's prompt is larger than one tool definition.
- **The full API in the prompt grows faster than classic tool definitions.** The
  `.d.ts` also holds every output type, which classic definitions leave out. With
  158 tools it is 32,000 tokens on every turn.
- **Search mode fixes that.** `codeMode({ api: "search" })` shows only the
  namespaces and `searchTools`. It costs one more turn and saves more than 90% of
  the input tokens for every task, the single lookup included.

## What is not measured

- How often a real model writes a working script on the first try. A failed type
  check costs one more turn, with the error and the line in the result.
- Latency. Fewer turns usually means less time, but tools and sandbox add some.
