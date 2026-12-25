# Qwik MCP

`@qwik.dev/mcp` gives an MCP client a Qwik coding guide, the Qwik documentation and API signatures, all bundled with the package, so they work before Vite starts and without network access. It also connects to a running Qwik development server to inspect routes, pages, components and errors, with browser rendering or Router SSR, independently of the DevTools panel.

## Setup

```sh
pnpm add -D @qwik.dev/mcp
```

The documentation tools need only the package and the client configuration below. For the live inspection tools, also add `qwikMcp()` before `qwikVite()` in `vite.config.ts`:

```ts
import { defineConfig } from 'vite';
import { qwikVite } from '@qwik.dev/core/optimizer';
import { qwikRouter } from '@qwik.dev/router/vite';
import { qwikMcp } from '@qwik.dev/mcp';

export default defineConfig({
  plugins: [qwikMcp(), qwikRouter(), qwikVite()],
});
```

For a browser-only Qwik app, omit `qwikRouter()` and keep your existing `qwikVite({ csr: true })` configuration. Start Vite and open the app in a local browser.

## MCP client configuration

The examples below run the installed package directly with Node.js 22.18 or later. They use the same package version as your Vite plugin and require no download at startup. The first argument points to the installed CLI; the second selects the Qwik project, the directory containing your app's `vite.config.ts` and `node_modules`. Passing only the project path to `npx --no-install` does not change where npm looks for the local package.

Apps created with `npm create qwik` already include `.mcp.json` and `.vscode/mcp.json` files that run `npx -y @qwik.dev/mcp`. It runs the installed package when `npx` starts in the app directory, and otherwise downloads the latest release, so install the package to keep its version and the offline tools tied to your project. The examples below run the installed CLI without going through `npx`.

### Codex

Add this to `.codex/config.toml` in your project, replacing `/absolute/path/to/project` with your project directory so the server finds it wherever Codex starts the process:

```toml
[mcp_servers.qwik]
command = "node"
args = ["/absolute/path/to/project/node_modules/@qwik.dev/mcp/dist/cli.js", "/absolute/path/to/project"]
```

Codex loads project configuration for trusted projects. You can also add the entry to `~/.codex/config.toml` for a personal configuration. Restart your Codex session after editing the file; in the CLI, use `/mcp` to check the connection. See the [Codex MCP documentation](https://developers.openai.com/codex/mcp).

### Claude Code

Create `.mcp.json` in your project root:

```json
{
  "mcpServers": {
    "qwik": {
      "type": "stdio",
      "command": "node",
      "args": ["node_modules/@qwik.dev/mcp/dist/cli.js", "."]
    }
  }
}
```

Claude Code starts the server in the directory where you run `claude` and resolves both paths from there, so the file has no machine-specific paths and is safe to commit. Run `claude` from the app directory: started from a subdirectory, it still reads this file, but the server fails or selects the wrong project. In a monorepo, create `.mcp.json` in the repository root, run `claude` from there and point both paths into the app, such as `apps/web/node_modules/@qwik.dev/mcp/dist/cli.js` and `apps/web`; if your package manager hoists `@qwik.dev/mcp`, use the `node_modules` that holds it. Approve the project MCP server when prompted, and use `/mcp` to check its status. See the [Claude Code MCP documentation](https://code.claude.com/docs/en/mcp).

### GitHub Copilot in VS Code

Create or update `.vscode/mcp.json`:

```json
{
  "servers": {
    "qwik": {
      "type": "stdio",
      "command": "node",
      "args": ["${workspaceFolder}/node_modules/@qwik.dev/mcp/dist/cli.js", "${workspaceFolder}"]
    }
  }
}
```

VS Code replaces `${workspaceFolder}` with the project directory. This format uses `servers`, whereas Claude Code uses `mcpServers`. Run **MCP: List Servers** from the Command Palette, select `qwik`, and start it. In Copilot Chat, select **Agent** mode and enable the Qwik tools in the tools picker. See the [VS Code MCP documentation](https://code.visualstudio.com/docs/agent-customization/mcp-servers).

### Check the connection

Ask your agent to call `get_project_info` and confirm that `root` is your app directory. `devServerRunning: false` means the CLI connected but Vite is not running with `qwikMcp()`. Start Vite and open the app in a browser to use the live inspection tools.

If the client cannot find `node`, set `command` to the absolute path of your Node.js executable. If it cannot find `cli.js`, check that `@qwik.dev/mcp` is installed in the selected project. On Windows, use forward slashes in paths, such as `C:/projects/my-app`, or escape each backslash as `\\` in JSON and TOML strings.

## Tools

| Tool                 | Inputs                                                                                                                   | Result                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `get_project_info`   | `{}`                                                                                                                     | Installed versions, script names, documentation match and running dev servers    |
| `list_routes`        | `{ devUrl? }`                                                                                                            | `routerInstalled` and Router's routes, source files, parameters, layouts         |
| `get_dev_errors`     | `{ url? }`                                                                                                               | Vite errors observed by the selected page, with source locations                 |
| `inspect_page`       | `{ url?, selector?, includeHtml?, includeSignalValues?, includeSerializedState?, includeSerializedVNodeTree?, offset? }` | Component tree, hooks, optional HTML, signal values, parsed state and VNode tree |
| `locate_element`     | `{ selector, url? }`                                                                                                     | Source `file`, `line`, `column` of the element, read from Qwik's dev location    |
| `search_docs`        | `{ query, limit? }`                                                                                                      | Ranked page or section IDs, titles, snippets and snapshot version                |
| `get_doc`            | `{ id }`                                                                                                                 | Markdown page or one section, source URL and snapshot version                    |
| `get_best_practices` | `{}`                                                                                                                     | Short Qwik coding guide and its bundled version                                  |
| `search_api`         | `{ query, limit? }`                                                                                                      | Ranked API report declarations, with signatures, import paths and `supported`    |
| `get_api`            | `{ name }`                                                                                                               | Every declaration of one exported name, with import paths and `supported`        |

`includeHtml` and `includeSignalValues` default to `false`. `selector` scopes the HTML fragment; component metadata still describes the page. HTML is current DOM, marked `source: "live-dom"`, limited to 64 KiB of UTF-8, with `truncated` indicating an incomplete fragment. It is not the original SSR response.

`locate_element` reads the `data-qwik-inspector` location Qwik writes on elements in development, for the first element matching `selector`; `matches` counts every match, so refine the selector when it is more than one. Elements Qwik did not render, such as nodes added by another script, have no location of their own: the result then comes from the nearest ancestor that has one, with `exact: false` and `tag` naming that ancestor. `source` is `null` when no ancestor has a location either, which is the case when the inspector is disabled (`qInspector`).

`includeSerializedState` and `includeSerializedVNodeTree` also default to `false`. They parse the page's Qwik state scripts and reconstruct a VNode tree from a copy of the DOM. Each returns `null` when no Qwik container or relevant state exists, or `{ source: "serialized-dom", content, truncated, nextOffset }` with a 64 KiB UTF-8 limit. These snapshots may differ from current signal values after interaction. `selector` does not scope them.

Each text result also includes `nextOffset`. If `truncated` is `true`, call `inspect_page` again with the same include flag and `offset: nextOffset`. Repeat until `nextOffset` is `null`. The offset counts UTF-8 bytes and applies to every selected text field, so request one text field at a time when paging. Page changes can mix snapshots across calls; if an offset becomes invalid, restart at `0`.

Hook metadata is collected by the shared DevTools instrumentation as components execute and their document-ready tasks run. Components that have not executed in the browser may appear in the tree without hook metadata. Snapshot entries are grouped by component source, so repeated instances share that metadata.

With several dev servers running in one project, `get_project_info` lists them in `devServers`, and `list_routes` takes `devUrl` to choose one (a URL with the same origin as one listed in `devServers`); without it, it refuses rather than guess and names the servers to choose from. The page tools need no `devUrl`: each call goes to the server whose connected pages include its `url`. With several pages connected, across all servers, provide the exact page URL. Duplicate tabs with the same URL must be closed until one remains. Missing pages, invalid selectors, missing runtime and disconnected servers return tool errors. Vite errors clear after successful HMR; this is not a project-wide typecheck or build report.

## Offline documentation

`get_best_practices`, `search_docs`, `get_doc`, `search_api` and `get_api` work without Vite, an open browser or network access. The short guide, documentation snapshot and API snapshot are bundled with the MCP package and carry its version. The documentation snapshot is generated from all Qwik documentation and API pages during the MCP build. MCP uses the same complete manifest as `llms.txt`; new documentation pages are discovered automatically during the build. It describes that release, which may differ from the Qwik version installed in your application.

The MCP server also sends workflow instructions during initialization: read the guide for Qwik code, look up exact signatures with the API tools, search the documentation for specific topics, then fetch the full page. Before porting Qwik v1 code, read the upgrade guide, `/docs/upgrade/`. The instructions describe which live tools require Vite and a connected browser.

`get_project_info` reads installed Qwik packages and project script names even when Vite is stopped. It returns `documentation.version` and `documentation.matchesProject`, which compares the bundled documentation version with the installed Qwik core version exactly. `devServerRunning` is `false`, `devServers` is empty and `devUrl` is absent until Vite starts; `devUrl` appears only while exactly one dev server runs. `routerVersion` reports the installed Router package; use `list_routes` to see whether the Router plugin is active.

Search first, then use a returned ID to read the page or section:

```json
{ "query": "useSignal", "limit": 5 }
```

```json
{ "id": "/docs/core/state/#usesignal" }
```

Search matches words in page titles, descriptions and Markdown content. Title and description matches rank first, then pages that use the query words most often, with extra weight for words in `##` headings. Each result points at its best-matching section, and `snippet` comes from that section. When that section starts at a heading and the ID fits `get_doc`'s 200-character input, `id` and `url` end with that anchor; otherwise they name the page, whose full text contains the snippet. `get_doc` with a section ID returns the heading and its content up to the next heading of the same or higher level; an ID without `#` returns the whole page. `limit` defaults to 5 and accepts 1 to 20. An unknown page ID or section anchor returns a tool error.

## API lookup

`search_api` and `get_api` read the declarations an app can import from the API Extractor reports of `@qwik.dev/core`, `@qwik.dev/router` and their subpaths, such as `@qwik.dev/core/optimizer`; CI fails when a report drifts from the source types. They leave out `@internal` declarations and names no published types export. Each declaration carries its signature, `importPath`, the module the published types export it from, and `supported`. A name the published `@qwik.dev/core` types leave out imports from `@qwik.dev/core/internal`; like every `/internal` path, it compiles but is outside the stable API. `supported` is `false` for those and for declarations tagged `@deprecated`, such as the v1 alias `QwikCityProvider`. `get_api` returns one entry per overload and per API report entry point that declares the name, each with its full signature and one `importPath`. Subpaths that alias another, such as `@qwik.dev/router/ssg` for `@qwik.dev/router/static`, are not listed separately.

Search matches words in names, report names and signatures. Exact names rank first, matching case first, then supported declarations, so for the query `provider`, `QwikRouterProvider` ranks above its deprecated alias, then names that contain more query words, and shorter names. A server type that `@qwik.dev/core/testing` repeats ranks below the original. Each result's `text` stops at a line end within 600 characters and then has `truncated: true`; `get_api` returns the whole declaration. `limit` defaults to 10 and accepts 1 to 50. An unknown name returns a tool error.

Some signatures end at a type the reports leave out, such as the `LoaderConstructor` that `routeLoader$` returns; search the documentation for those.

## Local access

The plugin runs only during development. Its internal endpoint accepts loopback connections with a random session token and rejects browser origins. Discovery files live in `node_modules/.cache/qwik-mcp`, have owner-only permissions on Unix, and are removed when the server closes. The MCP server ignores stale files from terminated processes. It checks that the process ID each file names is running, so it usually cannot find a dev server in a container when the MCP server runs outside that container. Page tools only see pages whose HMR connection comes from a loopback address. Other pages are ignored, and both the Vite log and the page tools' "No connected page" error name the addresses they connect from, for up to 20 addresses per dev server. A tunnel or reverse proxy on the same machine forwards connections from loopback, so page tools also see the pages its remote visitors open. Those pages can answer page tool calls with any content and receive the calls' arguments.

Use a standalone Vite server with HMR enabled, over HTTP or HTTPS; the internal endpoint listens on its own plain-HTTP loopback port. In middleware mode or with HMR off, as under Vitest, the plugin stays off and logs one info line. The CLI sends only MCP protocol messages to stdout. Tools inspect the running app and do not edit files, install packages or start builds. Returned HTML, hook metadata, signal values, parsed state and VNode tree are application content and may contain private information.

## Development

From the monorepo root:

```sh
pnpm build.core.dev
pnpm build.mcp
pnpm --filter @qwik.dev/mcp typecheck
pnpm test.mcp
```

Browser integration tests require Playwright Chromium. MCP bundles selected shared DevTools sources at build time, so publishing it does not require the DevTools UI package.
