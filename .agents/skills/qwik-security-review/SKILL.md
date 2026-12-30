---
name: qwik-security-review
description: Use when a change touches authentication, authorization, sessions, cookies, redirects, URL or filesystem path parsing, SSR, serialization, HTML/script output, request handling, server adapters, dependencies, lockfiles, package manager settings, release or build tooling, GitHub Actions, tokens, secrets, deployment credentials, caches, or artifacts.
---

# Qwik Security Review

Treat these changes as behavior changes, even when they look like config, dependency or CI maintenance.
Review the diff and the code it reaches, not the whole repository.

- **Name the line that rejects the bad input.** That the code looks safe proves nothing.
- **Reject what you don't expect:** malformed input, an unknown mode or host, a missing setting.
- **Keep secrets out** of logs, snapshots, artifacts, caches, generated files, error messages and what the
  browser gets.

## Qwik's Guards

When the change touches one of these, check that its guard still runs before the input is used, and reuse
it instead of writing another one.

### Router

Under `packages/qwik-router/src/`:

| The change touches                        | Qwik's guard                                                                                                                                            | In                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| A request's URL                           | `normalizeRequestUrl()` keeps `//x.com` on the server's own origin                                                                                      | `middleware/shared/url.ts`                                    |
| A POST, PUT, PATCH or DELETE request      | `checkCSRF()` compares its `Origin` header with the server's origin, unless the app sets `checkOrigin: false`                                           | `middleware/request-handler/resolve-request-handlers-core.ts` |
| A request's body                          | Over `requestBodyLimit`, 10 MB by default, the server answers with a 413                                                                                | `middleware/request-handler/request-body-limit.ts`            |
| Form data                                 | `isDangerousKey()` skips fields named after `__proto__`, `constructor` or `prototype`                                                                   | `middleware/request-handler/request-event-core.ts`            |
| A `server$` call                          | `runServerFunction()` only runs functions that the build registered. Layouts' middleware never runs for it: check access in the function or in a plugin | `middleware/request-handler/resolve-request-handlers-core.ts` |
| The page path that a loader request names | `resolveValidInternalFullPathname()` only accepts a path under the loader's own                                                                         | `middleware/request-handler/request-path.ts`                  |
| A redirect that the client follows        | `toSafeRedirectUrl()` only accepts `http:` and `https:`, not `javascript:`                                                                              | `runtime/src/utils.ts`                                        |
| A static file                             | `isStaticPath()` only accepts the build's folders and the files that the build listed                                                                   | `middleware/request-handler/static-paths.ts`                  |

### Core

Under `packages/qwik/src/`:

| The change touches                        | Qwik's guard                                                                  | In                                                  |
| ----------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------- |
| Text, attributes or tag names in the HTML | `escapeHTML()`, `isSSRUnsafeAttr()` and `VALID_ELEMENT_NAME`                  | `server/ssr-container.ts`                           |
| A value in an inline script               | `<` becomes `\u003C`, so that the value can't close the script                | `serializer/serialize.ts`, `server/preload-impl.ts` |
| Serialized state                          | `isSafeObjectKV()` drops `__proto__`, and functions under keys such as `then` | `core/shared/serdes/inflate.ts`                     |
| An error that an end-user sees            | `redactBoundaryErrorForDisplay()` hides its message in production             | `core/shared/error/error-handling.ts`               |

### Dependencies And Workflows

- **A dependency:** pnpm only runs the install scripts of the packages under `allowBuilds` in
  `pnpm-workspace.yaml`. For a new entry, read what its script runs and downloads. Check that the lockfile
  only changes for what you meant to add.
- **A workflow:** `scripts/workflows.unit.ts` checks its permissions, triggers, pinned actions and scripts.
  Check yourself that no secret reaches a fork's PR, a third-party action, a log or an artifact.

## Report

Put this in your final message, once per boundary that the change touches:

```md
- **Boundary:** an end-user controls X, which reaches Y.
- **Guard:** `file.ts` rejects X when Z.
- **Check:** `file.unit.ts` sends X with Z and expects a rejection. // or: not checked, because of X'
```
