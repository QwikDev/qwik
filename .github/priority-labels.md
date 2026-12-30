# Priority Labels

Maintainers give each issue and PR one priority label. `P1` and `P2` items go on the [Qwik Development board](https://github.com/orgs/QwikDev/projects/1). When unsure between two labels, pick the less urgent one.

- **`P1` Critical**
  - Issue: urgent, such as a security problem or a broken release, or a bug that significantly harms every Qwik project. An issue that blocks a release carries `P1` and that release's label.
  - PR: not necessarily urgent, but other maintainers must review it carefully. A rework of a core mechanism or of the architecture with a high risk of bugs or of breaking current APIs (scheduling, HTML streaming, Catch and Pending boundaries, signals and computeds, qwikloader, preloader, routeLoaders and server functions), a `major` changeset, or a large change in one of those areas.
- **`P2` Important**
  - Issue: a regression in a released version, a crash or data loss, a core feature broken with no workaround, or a bug or missing feature that many users hit.
  - PR: it matters, and a normal review is enough. A `minor` changeset, or 2000+ added or removed lines of lower-risk code such as tooling, lockfile and generated files aside.
  - Issue or PR: a substantial change to how the team works with agents in this repo, even as docs or a chore, such as a new skill or a new step in every plan or PR. It sets how fast the core team works, which affects every consumer, so maintainers want to discuss it. A fix or a few more rules in existing guidance don't count.
- **`P3` Minor**
  - Issue: a bug or request with limited reach.
  - PR: any other fix or feature, including a small fix in one of the areas above.
- **`P4` Nice to have**
  - Issue: small things such as typos, cosmetic issues and nice-to-haves.
  - PR: docs, chores, typos.

A PR from a branch of this repo that fixes an open `P1` or `P2` issue joins the board whatever its own label.
