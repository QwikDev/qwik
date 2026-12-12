# Contributing to Qwik

Thank you for taking an interest in contributing to Qwik! We appreciate you! 🫶🏽

Below are the guidelines on how to help in the best possible way.

## Submitting an Issue

Before creating a new issue, please search through open issues using the [GitHub issue search bar](https://docs.github.com/en/issues/tracking-your-work-with-issues/filtering-and-searching-issues-and-pull-requests). You might find the solution to your problem, or can verify that it is an already known issue.

We want a bug-free and best-performing project. That's why we take all reported issues to heart. But please be aware that if we can't reproduce the problem, we won't have a way of locating and adequately fixing it.

Therefore, to solve the problem in the best possible way, please create a minimal repository that reproduces the problem with the least possible code explaining and demonstrating the error.

Without enough information to reproduce the issue, we will close it because we can't recreate and solve it.

## Triaging Issues

Maintainers' agents triage new issues every week with the [`qwik-issue-triage`](./.agents/skills/qwik-issue-triage/SKILL.md) skill: they add labels and a priority, and ask for a reproduction when one is missing.

## Priority Labels

Maintainers give each issue and PR one priority label. `P1` and `P2` items go on the [Qwik Development board](https://github.com/orgs/QwikDev/projects/1). When unsure between two labels, pick the less urgent one.

- **`P1` Critical**: not necessarily urgent, but other maintainers must review or decide it carefully.
  - Issue: the fix needs a careful design decision from the team, such as a change to a core mechanism or a public API. Open `v2 GA` issues count as `P1`.
  - PR: a rework of a core mechanism or of the architecture with a high risk of bugs or of breaking current APIs (scheduling, HTML streaming, Catch and Pending boundaries, signals and computeds, qwikloader, preloader, routeLoaders and server functions), a `major` changeset, or a large change in one of those areas.
- **`P2` Important**: it matters, and a normal review is enough.
  - Issue: a regression in a released version, a crash or data loss, a security problem, a core feature broken with no workaround, or a bug or missing feature that many users hit.
  - PR: a `minor` changeset, or 2000+ added or removed lines of lower-risk code such as tooling, lockfile and generated files aside.
- **`P3` Minor**
  - Issue: a bug or request with limited reach.
  - PR: any other fix or feature, including a small fix in one of the areas above.
- **`P4` Nice to have**
  - Issue: small things such as typos, cosmetic issues and nice-to-haves.
  - PR: docs, chores, typos.

A PR from a branch of this repo that fixes an open `P1`, `P2` or `v2 GA` issue joins the board whatever its own label.

The board's columns move on their own from each item's state, so a card moved by hand goes back on the item's next change. The one exception is **Blocked**: set it by hand, and the card stays there until it leaves the board or its PR merges. The board holds only issues and PRs, no draft notes.

### `P1` and `P2` work from outside the core team

For a `P1` or `P2` change, open an issue first with the bug template. Explain the problem space and the current state, give a minimal reproduction (only the code needed to reproduce the problem, in full), and pick the priority you'd give it. We will likely close or redo a PR at these levels ourselves, so a clear issue helps us most. You can still open a PR.

## Submitting a Pull Request (PR)

### Branch Organization

We adopt [trunk-based development](https://trunkbaseddevelopment.com/) therefore all Pull Requests are made against the main branch.
Before releasing, we merge `main` into a release branch, for testing purposes.

### Good first issue

The issues marked with [_Good first issue_](https://github.com/QwikDev/qwik/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) are a good starting point to familiarize yourself with the project.

If you're not on the core team, start with [`P3`](https://github.com/QwikDev/qwik/issues?q=is%3Aissue+is%3Aopen+label%3AP3) or [`P4`](https://github.com/QwikDev/qwik/issues?q=is%3Aissue+is%3Aopen+label%3AP4) issues: they're smaller, and easier for us to review and merge. `P1` and `P2` issues usually need a design discussion with the team first.

Before solving the problem, please check with the maintainers that the issue is still relevant. Feel free to leave a comment on the issue to show your intention to work on it and prevent other people from unintentionally duplicating your effort.

### Sending a Pull Request

Before submitting a pull request, consider the following guidelines:

- Fork the repository into your own account.
- In your forked repository, create a new branch: `git checkout -b my-branch main`
- Make your changes/fixes.
- Run `pnpm fmt` to lint the code.
- Add a changeset with `pnpm change` if needed ([follow this tutorial](https://go.screenpal.com/watch/cZivIcVPJQV))
- Push your branch to GitHub: `git push origin my-branch`
- In GitHub, send a pull request to `QwikDev:main`.

> If you aren't sure your PR is ready, open it as a [draft](https://github.blog/2019-02-14-introducing-draft-pull-requests/) to make it clear to the maintainer.

### ⚠ Troubleshooting PR build issues on CI

Every PR is being automatically merged with `main` before the CI Github actions run.
That's why if the CI checks aren't passing your PR branch is probably not up to date.

**For non documentation PRs please do the following:**

1. Merge `main` into your PR branch
2. Run `pnpm api.update`
3. Run `pnpm build.full` (add `pnpm build.rust` if you made a change to the Rust code)
4. Commit and push any changes as a result of the above steps

## Local development

This is the best approach because all required dependencies will be installed in the docker container for you and won't affect your personal configuration in any way.

### Prerequisites

You need to have these tools up and running in your local machine:

- an editor. We recommend [VSCode](https://code.visualstudio.com/).
- one of the following:
  - [Nix](https://nixos.org)
  - [Docker](https://www.docker.com/)
  - Locally installed NodeJS v22+ (Rust is only needed for the Rust optimizer, see below)

#### Nix

[Nix](https://nixos.org/download.html) can be used on macOS and Linux. It keeps installation files in `/nix` and doesn't write anywhere else. It has a declarative configuration in the `flake.nix` file, which describes all the tools needed to build the project.

- Install it on your machine and enable flakes. The [DetSys installer](https://github.com/DeterminateSystems/nix-installer) makes that easy.
- run `nix develop` in the project root to open a shell with all the tools, or use `direnv` to have them automatically added into your current shell.

##### Nix + Direnv (optional)

You can additionally use [direnv](https://direnv.net/) to automatically load the dev environment when you enter the project directory.
There is also a VSCode plugin for direnv that reloads the extensions so they get environment changes.
When you install direnv, you'll need to allow it once with `direnv allow` in the project root. From then on, when you `cd` into the project, it will automatically have the correct tools installed.

#### Docker

- Install the [Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) extension in your VSCode.
- Once installed you will be prompted to 'Reopen the folder to develop in a container [learn more](https://code.visualstudio.com/docs/devcontainers/containers) or Clone repository in Docker volume for [better I/O performance](https://code.visualstudio.com/docs/devcontainers/containers#_quick-start-open-a-git-repository-or-github-pr-in-an-isolated-container-volume)'. If you're not prompted, you can run the `Dev Containers: Open Folder in Container` command from the [VSCode Command Palette](https://code.visualstudio.com/docs/getstarted/userinterface#_command-palette).

Alternatively you can use [devcontainers/cli](https://github.com/devcontainers/cli):

- Install devcontainers following their documentation.
- In your terminal navigate to the Qwik's project root directory.
- Then run `devcontainer up --workspace-folder .`. This command will start a Docker container with all required environment dependencies.

> [!TIP]
> If you are using Podman, be sure to update the [VSCode dev container settings](https://code.visualstudio.com/remote/advancedcontainers/docker-options#_podman). Don't forget to allocate enough resources to the Podman machine to avoid slow builds.

> [!NOTE]
> You may run into an `EEXISTS` error when the Dev Container runs the "updateContentCommand" script. This may happen if pnpm gets installed automatically during the setup process. You can ignore the error because the container will be setup correctly, then run `pnpm install` in the project root once the container is connected and the terminal is available.

> [!CAUTION]
> The Dev Container may not work on Windows properly due to a difference with Windows container host volume permissions and ownership. It's recommended to use Mac or Linux instead, or configure your environment to build the project without Dev Containers.

##### Using development container without Dev Containers and VSCode

If you would like to make use of the development container solution, but don't use VSCode or Dev Containers, you still can do so, by following steps:

- Build development container locally: `cd .devcontainer; docker build -t qwik-container .`
- Run development container from Qwik project root, binding the directory to container: `cd ..; docker run --rm -d --name qwik-container -p 3300:3300 -p 9229:9299 -v $PWD:/home/circleci/project -t qwik-container`

Docker command does:

- Create a new container that is removed once stopped,
- In daemon mode,
- With name `qwik-container`,
- That exposes the ports `3300` and `9229`, and
- Binds `qwik` project directory to container working directory.

##### Podman extras

> This section is highly influenced by SO answer: https://serverfault.com/a/1075838/352338
> If you use [Podman](https://podman.io/) instead of Docker as your containers engine, then you need to know the following:

- Container runs as user `circleci` with UID `1001` and GID `1002`.
- As you are accustomed to using Podman, you will need to append `:Z` to `volumes | -v` parameter so the command becomes:

```bash
$ subuid_size=65536
$ subgid_size=65536
$ container_uid=1001
$ container_gid=1002
$ podman run --rm \
    --user $container_uid:$container_gid \
    --uidmap=0:1:$container_uid \
    --uidmap=$((container_uid + 1)):$((container_uid + 1)):$((subuid_size - $container_uid)) \
    --uidmap=$container_uid:0:1 \
    --gidmap=0:1:$container_gid \
    --gidmap=$((container_gid + 1)):$((container_gid + 1)):$((subgid_size - $container_gid)) \
    --gidmap=$container_gid:0:1 \
    -d --name qwik-container \
    -p 3300:3300 -p 9229:9299 \
    -v .:/home/circleci/project:Z \
    -t qwik-container
```

#### Locally installed tools

If you're not able to use the dev container, make sure you have NodeJS v18+ installed, as well as `pnpm`.

1. Node version >= `22`.
2. Make sure you have [pnpm](https://pnpm.io/installation) installed.
3. run `pnpm install`

The local scripts and tests use the TypeScript optimizer, so no Rust toolchain is needed for
day-to-day work. Only building or testing the Rust optimizer (`@qwik.dev/optimizer`) needs it:

1. Make sure [Rust](https://www.rust-lang.org/tools/install) is installed.
2. Install [wasm-pack](https://rustwasm.github.io/wasm-pack/installer/) with `cargo install wasm-pack` .

> On Windows, Rust requires [C++ build tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/). You can also select _Desktop development with C++_
> while installing Visual Studio.

### AI Assistants

The repo-wide agent guidance lives in [AGENTS.md](./AGENTS.md); `CLAUDE.md` only imports it. Task
skills live in [.agents/skills/](./.agents/skills/), where Codex reads them, and `.claude/skills`
is a symlink to that folder for Claude Code. Edit these files by hand; nothing is generated.

On Windows, turn on Developer Mode and run `git config --global core.symlinks true` before you
clone, so the `.claude/skills` symlink works.

If you ran Ruler in this checkout before, delete its old Codex skills once:

```sh
rm -rf .codex/skills
```

---

## Development

To build Qwik for local development, install the dev dependencies using [pnpm](https://pnpm.io/) and then do an initial build.

```shell
pnpm install && pnpm build.full
```

This builds every JavaScript package with the TypeScript optimizer and does not need Rust. If you want to work on the Rust optimizer, see [Rust optimizer build](#rust-optimizer-build).

> [!NOTE]
> After running `build.full`, you may see Git diffs for API-related files and `JSXNode`. You should run the `api.update` script to resolve them.

### Fast build

This will build only Qwik and Qwik Router and their types. This is not enough to run the docs.

```shell
pnpm build.core
```

### Custom build

Once you have done a full build, the types are built, and you can build just the code you're working on. For qwik and qwik-router, you can do very fast rebuilds with

```shell
pnpm build --dev --qwik --qwikrouter
```

The `--dev` flag skips type checking and generating.

You can run `pnpm build` without parameters to see which flags are available. Notable:

- `--tsc`: build types
- `--api`: build API docs and type bundles. Requires `--tsc` to have run.
- `--build`: Qwik (you'll probably also need `--dev`)
- `--qwikrouter`: Qwik Router (you'll probably also need `--dev`)
- `--qwikreact`: Qwik React
- `--eslint`: Eslint plugin

E.g. to build only the React integration, you'd run `pnpm build --qwikreact`.

### Full build

It will build **everything** except the Rust optimizer bindings.

- Builds each submodule
- Generates bundled `.d.ts` files for each submodule with [API Extractor](https://api-extractor.com/)
- Checks the public API hasn't changed
- Builds a minified `core.min.mjs` file
- Generates the publishing `package.json`

```shell
pnpm build.full
```

The build output will be written to `packages/qwik/dist`, which will be the directory that is published to [@qwik.dev/core](https://www.npmjs.com/package/@qwik.dev/core).

### Rust optimizer build

The Rust optimizer (`@qwik.dev/optimizer`) is kept for parity comparison and is still what published apps use by default. It is built separately, and only this step needs the Rust toolchain and `wasm-pack`:

```shell
pnpm build.rust
```

> First build might be very slow. Use `pnpm build.rust.dev` for a faster unoptimized build.

This writes the native and WASM bindings to `packages/optimizer/bindings`. Alternatively, `pnpm build.platform.copy` downloads the published bindings instead of compiling them. The bindings are only needed by projects that use the Rust optimizer, such as the starters exercised by `pnpm test.e2e.cli`.

Rust-specific commands: `pnpm lint.rust`, `pnpm test.rust`, and `pnpm test.rust.update` to update the Rust test snapshots after you've made changes to the Rust code.

To run the e2e suites against the Rust optimizer once the bindings exist, set `QWIK_OPTIMIZER=rust`; it overrides the `tsOptimizer` option everywhere (`QWIK_OPTIMIZER=ts` does the reverse). CI runs the qwik, adapters and React e2e suites on both optimizers.

### Run in your own app

Say you made changes to the repo and you want to try them out in your app. Once built, all the Qwik packages are directly usable in your project by using the linking in your package manager.

This is very easy to do with `pnpm`:
Assuming qwik is in `../qwik`, run this inside the root of your app:

```shell
pnpm link ../qwik/packages/qwik
pnpm link ../qwik/packages/qwik-router
```

Other package managers probably need to first be told about the packages. For example, with `bun` you need to `cd ../qwik/packages/qwik` and `bun link`, repeat for `qwik-router`. Then in your app run `bun link @qwik.dev/core @qwik.dev/router`.

If you can't use package linking, just copy the contents of `packages/qwik` into your projects' `node_modules/@qwik.dev/core` folder, and/or the contents of `packages/qwik-router` into your projects' `node_modules/@qwik.dev/router` folder.

### Working on the docs site

At the root of the Qwik repo folder run:

```shell
pnpm docs.dev
```

### To open the test apps for debugging run

```shell
pnpm serve
```

### Unit Tests Only

Unit tests use [vitest](https://vitest.dev)

```shell
pnpm test.unit
```

### E2E Tests Only

E2E tests use [Playwright](https://playwright.dev/).

To run the Playwright tests headless, from start to finish, run:

```shell
pnpm test.e2e.chromium
```

The preloader suite builds its own app and counts the network round trips each click waits for. Its
round-trip counts assume a production core build, so run `pnpm build.core` first:

```shell
pnpm build.core
pnpm test.e2e.preloader
```

Finally, you can use `pnpm --filter` command to run packages' commands, for example:

```shell
pnpm --filter qwik-docs start
```

More commands can be found in each package's package.json scripts section.

### Updating dependencies

To update all dependencies, run:

```shell
pnpm deps
```

This will show an interactive UI to update all dependencies. Be careful about performing major updates, especially for the docs site, since not all functionality has test coverage there. Be sure to test thoroughly.

## Starter CLI `create-qwik`

- [Starter CLI](https://github.com/QwikDev/qwik/blob/main/starters/README.md)

## Pull Requests

- [Open Qwik in StackBlitz Codeflow](https://pr.new/github.com/QwikDev/qwik/)
- Review PR in StackBlitz
  ![image](https://user-images.githubusercontent.com/4918140/195581745-8dfca1f9-2dcd-4f6a-b7aa-705f3627f8fa.png)

### Coding conventions

Write code that is clean, simple and easy to understand. Complicated one-liners are generally frowned upon, unless they are for performance reasons and are clearly marked as such with a comment and explanation.

When code does something unexpected, add a comment explaining why.

When a comment is longer, prefer using `/** */` JSDoc comments as that will be auto-formatted as Markdown.
JSDoc comments will also become part of the API documentation when they apply to exports, so write them as such.

`pnpm fmt` is your friend, and we recommend setting up Prettier and using format-on-save in your editor.

### Commit conventions

If you don't follow these commit conventions, your PR will be squashed. This means your local branch will not be part of the commit history of the target branch.
For larger PRs, it would really help if you follow these guidelines.

- Create a commit for each logical unit and make sure it passes linting.
- Keep your commits focused and atomic. Each commit should represent a single, coherent change.
- If you have commits like `wip lol` or `fixup`, squash them. Use `git rebase -i`.
- Commits must follow the format: `type(scope): description`
  For example: `feat(qwik-router): confetti animations` or `chore: pnpm api.update`

  Common types include:
  - feat: A new feature
  - fix: A bug fix
  - docs: Documentation only changes
  - lint: Changes that do not affect the meaning of the code (white-space, formatting, etc)
  - refactor: A code change that neither fixes a bug nor adds a feature
  - perf: A code change that improves performance
  - test: Adding missing tests or correcting existing tests
  - chore: Changes to the build process or auxiliary tools and libraries such as documentation generation

  The `scope` is optional and should be a short identifier for the changed part of the code.

- Use the imperative mood in the description. For example, use "add" instead of "added" or "adds".
- For consistency, there should not be a period at the end of the commit message's summary line (the first line of the commit message).

### Writing good commit messages

In addition to writing properly formatted commit messages, it's important to include relevant information so other developers can later understand _why_ a change was made. While this information usually can be found by digging into the code, pull request discussions or upstream changes, it may require a lot of work.

- Be clear and concise in your commit messages.
- Explain the reason for the change, not just what was changed.
- If the commit fixes a specific issue, reference it in the commit message (e.g., "Fixes #123").

### Adding a changeset

Whenever you make a change that requires mentioning in the changelog, you should add a changeset. This will automatically generate meaningful release notes and changelog files.

You can add multiple changesets in a PR, for example because you implement different features for different packages, or because you have multiple noteworthy commits.

You create a new changeset file by running:

```shell
pnpm change
```

This will ask you which packages should be included in the changeset, and if the changes require a new version bump. Generally you should not select `major`, and you should only select `minor` if there are new features or significant improvements. If you don't select either it will become `patch`.

For your convenience, we prepared a video tutorial that covers the process of adding a changeset:

[📽 TUTORIAL: Adding a changeset](https://go.screenpal.com/watch/cZivIcVPJQV)

## PR merging (maintainers)

Make sure the PR follows all the guidelines in this document. Once you think the PR is good to merge, if the commits are "nice", you can merge the PR. If not, squash the PR.

In case the PR is stuck waiting for the original author to apply a trivial
change (a typo, capitalization change, etc.) and the author allowed the members
to modify the PR, consider applying it yourself (or commit the existing review
suggestion). You should pay extra attention to make sure the addition doesn't go
against the idea of the original PR and would not be opposed by the author.

## Releasing (maintainers)

Merge the "version" PR, that is automatically created when a PR with a changeset is merged. You can first edit the files it created to get a nicer changelog.

Once CI passes, the GitHub Action will publish the new version to NPM.
