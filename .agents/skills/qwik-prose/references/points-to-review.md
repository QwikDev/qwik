<!-- Used by qwik-plan, qwik-pull-request, qwik-test-coverage -->

# Points to review

A point that the user settles stays, with their reason instead of yours.

👀 marks a point that the user confirmed, or said is out of scope. Before you remove one, tell the user.

## Behavior to confirm

```md
1. **Case A:** `API` / logic X does Y because of Z. // the user hasn't answered yet
2. 👀 **Case B:** `API` / logic X' does Y' because of Z'. // the user confirmed it
```

## Risks

A risk is a security, performance or maintenance problem that is both severe and hard to test. Most
changes have none.

```md
1. **Case A:** It happens when X, because of Y. Check `file.ts`.
```

## Out of Scope

What the PR should not tackle: unrelated work, follow-ups, and cases left for later.

```md
// The problem only: no reason, no next step

1. `API` / logic X still does Y when Z.
2. 👀 `API` / logic X' still does Y' when Z': #1234. // only a PR that fixes exactly this
```
