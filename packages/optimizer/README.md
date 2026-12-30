# @qwik.dev/optimizer

Runtime optimizer APIs and platform bindings for Qwik.

## Build it from source

The rest of the repo uses the TypeScript optimizer. You only need this one to change it, or to run a project that uses it, such as the starters in `pnpm test.e2e.cli`.

1. Install [Rust](https://www.rust-lang.org/tools/install) and [wasm-pack](https://rustwasm.github.io/wasm-pack/installer/). On Windows, Rust also needs the [C++ build tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/).
2. Run one of these in the root of the repo. They write the bindings to `packages/optimizer/bindings`.

| To                                        | Run                        |
| ----------------------------------------- | -------------------------- |
| build the bindings, slowly at first       | `pnpm build.rust`          |
| build them faster, without optimizations  | `pnpm build.rust.dev`      |
| download the published ones, without Rust | `pnpm build.platform.copy` |

To check and test your change, see the [`qwik-optimizer`](../../.agents/skills/qwik-optimizer/SKILL.md#rust-optimizer) skill.
