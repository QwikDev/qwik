# Contributing to Qwik

Thank you for contributing to Qwik! 🫶🏽 Ask your questions in the #contributors channel on [Discord](https://qwik.dev/chat).

## Working with agents

Start your agent in [your clone of Qwik](#set-up), even if you only want to report a bug: there it finds [AGENTS.md](./AGENTS.md) and our [skills](./.agents/skills/), which cover the issue, the fix and the PR. Before you post, read what it wrote and follow the steps yourself.

On Windows, turn on Developer Mode and run `git config --global core.symlinks true` before you clone, or Claude Code won't find the skills.

## Reporting issues

A good issue can help us more than a PR, especially for a [`P1` or `P2`](./.github/priority-labels.md) problem: we will likely close or redo a PR at these levels ourselves.

1. Search the [open issues](https://github.com/QwikDev/qwik/issues) first.
2. Reproduce the problem in a fresh app. Without `@rc`, you get Qwik v1:

   ```shell
   pnpm create qwik@rc empty my-repro
   ```

3. Fill in the [bug form](https://github.com/QwikDev/qwik/issues/new?template=bug.yaml) with the least code that shows the problem, then the steps to follow. When pasting that code into a fresh app isn't enough, link your app's repository too. See [how we write a reproduction](./.agents/skills/qwik-prose/references/issue.md#reproduction).

Never report a security problem in a public issue: follow [SECURITY.md](./SECURITY.md).

## Making a pull request

To fix a docs page, click "Edit this page" beside it: GitHub opens its file, and makes the PR for you. For anything else:

1. Pick a [`good first issue`](https://github.com/QwikDev/qwik/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22), or one labeled [`PR welcomed`](https://github.com/QwikDev/qwik/issues?q=is%3Aissue+is%3Aopen+label%3A%22PR+welcomed%22), [`P3`](https://github.com/QwikDev/qwik/issues?q=is%3Aissue+is%3Aopen+label%3AP3) or [`P4`](https://github.com/QwikDev/qwik/issues?q=is%3Aissue+is%3Aopen+label%3AP4). A `P1` or `P2` change needs a design discussion on an issue first.
2. Comment on the issue, so we can tell you if it's still relevant and nobody else does the same work.
3. [Set up](#set-up) the repository, and branch from `main`.
4. Write the code and its [tests](./.agents/skills/qwik-test-coverage/SKILL.md), as [Code Quality](./AGENTS.md#code-quality) says. The words to use are in the [glossary](./.agents/glossary/).
5. Commit as [Commits](./AGENTS.md#commits) says. Otherwise, we squash the PR. Each commit lists what you add that already exists elsewhere: to turn that off, run `git config qwik.findDuplicates false`.
6. Run the [checks](./.agents/skills/qwik-pull-request/SKILL.md#checks), and add a [changeset](./.agents/skills/qwik-pull-request/SKILL.md#changeset) with `pnpm change`. This [video](https://go.screenpal.com/watch/cZivIcVPJQV) shows how.
7. Open the PR and fill in its template. Open it as a draft if it isn't ready.

If CI fails on something you didn't touch, merge `main` into your branch: CI runs on your PR merged with `main`.

## Set up

You need [Node](https://nodejs.org) 22.18+ (`.nvmrc` pins 24) and [pnpm](https://pnpm.io/installation) 11.22+. Fork the repository, clone your fork, then run in its root:

```shell
pnpm install
pnpm build.full
```

If Git then shows changes in API files, run `pnpm api.update`.

Optional:

- **[Nix](https://nixos.org/download.html):** with flakes enabled, `nix develop` gives you every tool, on macOS and Linux.
- **Dev container:** open the project with the VS Code [Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) extension. It may not work on Windows.

## Build and test

```shell
pnpm build.core.dev         # rebuild Qwik and Qwik Router after a change
pnpm build.core             # build them for production
pnpm vitest run <file>      # run one unit test file
pnpm test.unit              # run all the unit tests
pnpm test.e2e.chromium      # run the e2e tests, on the last build
```

[Setup And Iteration Loop](./AGENTS.md#setup-and-iteration-loop) lists the others. The [Rust optimizer](./packages/optimizer/README.md) and the [`create-qwik` CLI](./starters/README.md) have their own guide.

### Run in your own app

To try `main` or a PR, you don't need a clone: install its [nightly packages](./README.md#nightlies).

To try your own changes, first build them. Apps use the Rust optimizer by default, so download it once, in your clone:

```shell
pnpm build.platform.copy
```

Then run this in your app, with Qwik cloned in `../qwik`:

```shell
pnpm link ../qwik/packages/qwik
pnpm link ../qwik/packages/qwik-router
```

If your package manager can't link, copy the contents of these two folders into your app's `node_modules/@qwik.dev/core` and `node_modules/@qwik.dev/router`.
