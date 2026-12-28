# Comparative analysis

Title it `# <Topic> — comparative analysis`, then open with one paragraph on the problem space: the
general problem, outside this codebase, and the choices it forces.

A **dimension** is one choice the design must make; its **options** are the possible answers. A
**use case** is a real situation an option passes (1), passes in part (0.5) or fails (0). Weight
each use case: ×3 decisive, ×2 or ×1. An option that fails a decisive use case is out, whatever its
total.

A dimension can end with no option left, when each one fails a decisive use case. That is a valid
result: report it as it is. Never lower a weight or raise a score to get a winner.

Write what the design is: leave out the options and use cases that were dropped, and how the
analysis reached its picks. Name the exact thing each sentence is about: when two kinds behave
differently, say which one.

## IDs

| ID      | Names                    |
| ------- | ------------------------ |
| `D1`    | dimension 1              |
| `D1b`   | option b of D1           |
| `D1.3`  | use case 3 of D1         |
| `D1.3b` | option b's score on D1.3 |

Number dimensions in document order. Letter each dimension's options a, b, c in column order. Number
each dimension's use cases from 1, by weight, decisive first. A use case that tests two dimensions
sits in each, with an ID in each. When you add, drop or move a use case, renumber its dimension
only, and update every reference to the IDs that changed, in this doc and in the docs that cite it.
Cite another doc's use case with its path: `(*router/navigation.md*, D2.3)`.

Lay the analysis out in this order. Leave out Given or Out of scope when it has nothing to list.

## Given

One bullet per rule the use cases rely on and this analysis doesn't decide, with the doc that
decides it. Keep each to one line: point to that doc, don't retell it, and leave out a rule no use
case relies on. A report the scores rely on, such as a dev warning, is listed here too.

## Out of scope

One bullet per topic this analysis leaves undecided, with the doc that owns it, and what is left for
later.

## Summary

Open with: "✗ marks a decisive use case an option fails: the option is out, whatever its total."
Then one table per dimension. Bold the winner; when every option is out, bold none:

**D1 — <the choice>**

| UC                                             | Weight        | a — <Option> | b — <Option> |
| ---------------------------------------------- | ------------- | ------------ | ------------ |
| D1.1 — <what must hold, in its reader's words> | ×3 (decisive) | 1            | 0 ✗          |
| D1.2 — <…>                                     | ×2            | 0            | 1            |
| **Weighted**                                   |               | **3**        | 2, ✗ D1.1    |

## Dimensions

Per dimension, under **D1 — <the choice>**, one bullet per option: its letter and name, as in
**a — Inline script**, one sentence on how it behaves, and a one-line code example.

- A dimension asks one question. Split one whose options answer two, and merge two that ask the
  same one.
- A choice that Given or another doc already settles is not a dimension.
- An option sits in one dimension only. Two options that would score the same on every use case
  are one option.

## Use cases

Grouped by dimension, under `### D1 — <the choice> — <Option> vs <Option>`. Per use case:

#### D1.1 — <title> — **DECISIVE** (or ×2, ×1)

<code example, when one applies>

✅ **<options that score 1>** — what happens.

☑️ **<options that score 0.5>** — what holds and what doesn't. (only when an option scores 0.5)

❌ **<options that score 0>** — what goes wrong, in product terms. (only when an option scores 0)

| a — <Option> | b — <Option> | c — <Option> |
| ------------ | ------------ | ------------ |
| 1            | 0.5          | 0            |

**Eliminated: <options>.** (decisive use cases only)

A use case is an outcome someone wants, and it holds whichever option is picked:

- Title it in its reader's words: product words for an end user's outcome, the codebase's words for
  a developer's or an agent's. Keep that goal when you reword the title.
- Never title it with one option's rule: that rules the others out by definition.
- Merge two use cases that test the same thing, and give each case its own snippet under a one-line
  intro.
- Keep a use case every option passes: it verifies the design.
- Leave the upgrade path out. How existing code moves to the design belongs to the plan of the
  change, not to the analysis.

Its code example is what a developer would really write:

- Write it in full: every function the outcome depends on.
- Give every option the same level of detail. Work hidden behind a helper makes an option look
  cheaper than it is.

Score each option on its own terms:

- Score what the option's own rule does, with the code its users would write. What the rule
  documents is expected, not a failure.
- A snippet written another option's way tests nothing, and code a user shouldn't have to write
  doesn't make an option pass.
- Score against the other dimensions' picks. When a score holds only under another dimension's
  option, name that option in the line.
- A mistake the tooling reports to the developer scores 0.5, not 0.

## Decision

One line per dimension: **D1 — <the choice>** — <option>.

When every option is out: **D1 — <the choice>** — **(open)**: every option fails a decisive use
case. Then one line on what each option fails, and no pick.
