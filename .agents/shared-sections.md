# Shared Sections

Issues, plans, PR descriptions and reviews share these sections. They let the team decide fast: a
reader should find what they need in a minute, and nothing else. Leave out anything that only shows
you did the work.

## What Goes Where

- **Only what matters:** keep a point only when it could change what the reader decides or checks.
- **Once:** each point has one place, below. Another section that needs it gives its number.
- **Most important first:** in each section, with the details nested under the point they explain.
- **No empty section:** leave it out.

| Point                                                                 | Place                    |
| --------------------------------------------------------------------- | ------------------------ |
| Why the change is needed, what fails today, the code examples         | The issue                |
| The solutions weighed                                                 | The plan or the issue    |
| A result that the change brings, and that may be wrong for the reader | Behavior to confirm      |
| A problem that a test can catch                                       | A test, and nothing else |
| A severe problem that no test can reliably catch                      | Risks                    |
| A problem that the change leaves alone                                | Out of Scope             |
| A minor risk, how the work went, what the diff already shows          | Nowhere                  |

**👀** goes before a title in Behavior to confirm or Out of Scope only when the user explicitly
confirmed that behavior, or said that the point is out of scope. A point they discussed, passed over
or didn't answer gets none.

## 🤔 Behavior to confirm

A result that the change brings or changes, and that may be wrong for the end-user or the developer
even when the code does exactly what was planned. The user settles each one.

- Write each one once, however many tests share it. Its tests carry its number: `🤔1`.
- Once the user settles it, the **Author's choice**, with their reason, replaces the
  **Agent's pick**.
- A 👀 point stays for as long as the code gives that result, so that reviewers can weigh it too. If
  the user asks to remove it, tell them so first.

```md
## 🤔 Behavior to confirm

1. 👀 **The URL changes before the screen does.**
   - **Result:** after the click, the URL is `/B/` while `/A/` is still on screen.
   - **Other result:** the URL stays `/A/` until `/B/` renders.
   - **Author's choice:** the first, because WebKit can ignore a history entry pushed after the click
     is over, and Back would then leave `/A/`.
2. **The current route changes before the screen does.**
   - **Result:** while the component's bundle for `/B/` is in-flight, the current route is `/B/`.
   - **Other result:** it stays `/A/` until `/B/` renders.
   - **Agent's pick:** the second, so that the current route is always the one on screen.
```

## ⚠️ Risks

A risk is both severe and hard to test reliably. Most changes have none.

- **Security:** someone could read or change what they shouldn't.
- **Performance:** many users would wait longer or download more, in a way that no test can count.
  The Performance areas in `.agents/glossary/general.md` list where to look.
- **Maintenance:** later changes get much harder, or a public API locks us in.

```md
## ⚠️ Risks

1. **A user could get another user's data.**
   - **How:** a CDN can now cache `q-loader` responses, and some CDNs ignore the session cookie.
   - **Review:** where `src/cache.ts` sets `Cache-Control`.
```

## Tests

One tree per test file, in a code block. Each test starts with its marks, in this order, with no
spaces between the emojis:

- `✓` for a test that exists, `+` for a new one, `~` for a changed one, `-` for a removed one.
  - Existing tests keep their real names unless a rename reads clearer.
  - A changed test is `~ previous name -> new name`, `~ name` when only its body changes, or
    `~ name (moved from <where it was>)` when it only moves.
- `❌` when the code already exists and the test fails on it. End the title with what happens today:
  `+ ❌ WHEN the user clicks the counter THEN it goes up (today, it does not)`.
  - That note only says what its own test shows: a failure that no test checks needs a test.
  - When several tests fail in the same cases of a loop only, say which cases once, at the end of the
    `describe` line.
  - Run a case to know that it fails, or tell the user that you only read the code.
- `🤔1` when the test may expect the wrong behavior. The number points to Behavior to confirm, and the
  test gives no reason of its own. With several: `+ ❌🤔1,3 WHEN …`.

## Out of Scope

A problem that a reader could expect this change to fix, and that it leaves alone. Say what the
problem is and stop there: no reason, no next step. Add a link only when another PR fixes exactly that
problem.

```md
## Out of Scope

1. 👀 A failed task never runs again.
2. The queue has no size limit: #1234.
```
