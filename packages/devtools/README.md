# Qwik DevTools

![Qwik DevTools](https://raw.github.com/QwikDev/devtools/main/assets/screenshot.png)

Enhance your Qwik development experience with DevTools that provide real-time insights into your application, dependencies, and setup.

## Installation

> Qwik DevTools requires **Qwik v2.0.0-beta.1 or higher**.

```shell copy
npm install @qwik.dev/devtools -D
```

```shell copy
pnpm add @qwik.dev/devtools -D
```

```shell copy
yarn add @qwik.dev/devtools -D
```

## Setup

Add the plugin to your `vite.config.(m)ts`:

```ts copy
import { qwikDevtools } from '@qwik.dev/devtools';

export default defineConfig({
  plugins: [
    qwikRouter(),
    qwikVite(),
    tsconfigPaths(),
    qwikDevtools(), // 👈 Add the plugin here
  ],
  ssr: {
    noExternal: ['@qwik.dev/devtools']; // 👈 Add the plugin here
  }
});
```

### Vite DevTools dock

Install `@vitejs/devtools` to use Qwik DevTools in the Vite DevTools dock. This integration
has been verified with Vite 8.3.8 and `@vitejs/devtools` 0.8.3; older Vite versions continue
to use the in-app overlay when the host is unavailable. Follow the Vite DevTools authorization
prompt when connecting a browser.

The default `qwikDevtools({ mode: 'auto' })` uses the dock when the host is enabled and
otherwise uses the overlay. Set `mode: 'overlay'` to always use the overlay, or `mode: 'dock'`
to require the dock (a warning is logged if no host is enabled). Host registration selects the
dock before the browser connects, so use `overlay` if authorization or the dock cannot be used.

The dock's page panels require a same-origin embedded application page. Standalone DevTools
windows and cross-origin frames are not supported. The dock uses the Vite server's
`/__qwik_devtools__/` path for its own assets, independently of the application's base.

## QRL Chunks

Run the development server, visit a page and open **QRL Chunks** in Qwik DevTools.
If you customized the sidebar, look under **More tools**.
**Build Analysis** still opens the bundle visualizer.

The graph connects source files, QRLs and development modules. It includes application
files Vite has compiled for the client during this server session, including prefetched
modules and requests from other tabs. Opening the graph reads the existing results
without scanning the project or starting a build. Navigate or edit a file to see the
graph update as Vite compiles more modules. Restarting the server clears the graph.
Compilation alone cannot tell you whether a handler ran.

- Search by file path, symbol or context such as `onClick$`.
- Drag to pan. Zoom with the buttons or hold Ctrl or Command and scroll.
- Select a source file to see its modules, or a module to trace its source.
  Select a QRL to highlight its path. **Back to project** restores your filters,
  zoom and position.

Select a QRL to inspect calls and downloads from the current page. Only successful
calls contribute to execution totals. For non-component client QRLs that return
promises, DevTools records the invocation without a duration and leaves settlement
unobserved to preserve browser rejection reporting. The latest server render is shown separately.
DevTools can time a direct re-export such as `$(pay)` when the imported module
declares a local function without detected binding writes or a `const` initialized
with a function. It reads the binding at call time so circular imports can finish
loading. For mutable functions, values and chains of re-exports, the drawer marks
execution timing as unavailable and still shows downloads.

The page keeps up to 2,048 recent calls and 2,048 recent downloads. When a log fills,
DevTools drops its oldest half in one batch and keeps the totals. **Clear history**
resets both logs and their page totals. If the Vite connection or the optimizer's
segment API is unavailable, the panel shows the page's Performance view with
whatever timing data the page has collected. Reload the page if the initial Vite
connection failed.

### Static build report

Enable static Vite DevTools output in your Vite config alongside `qwikDevtools()`:

```ts
devtools: {
  build: { withApp: true },
}
```

Run `vite build`, serve the output directory with a static file server, and open
`/__devtools/` at the origin root. Select **QRL Chunks** to trace QRLs to their
final output chunks using the client build's `q-manifest.json`.

The number on a line counts QRLs connecting one source to one output. Use
**Shared only** to find chunks containing QRLs from multiple sources.
**Size** sorts by the manifest's code length for the entire output chunk.

If Vite DevTools fails while setting up a built-in panel, set `builtinDevTools: false`
for the build to generate a report with only the Qwik panel.

The static report embeds source paths and build details in its RPC data. Removing
`q-manifest.json` still leaves that mapping in the report. Exclude both the report
and its RPC data from public deployments or restrict access to trusted viewers.

## Features

- 🔍 Route Explorer
- ⚡️ Dependency Explorer
- 📊 Asset Explorer
- 🐞 Debug Tools

## Contribution Guide

Please refer to the [Contribution Guide](https://github.com/QwikDev/qwik/blob/main/CONTRIBUTING.md). Sharing feedback and feature request with GitHub issues is welcome.

## Community

Join our vibrant community:

- 🐦 Follow [@QwikDev](https://twitter.com/QwikDev) on Twitter
- 💬 Join our [Discord](https://qwik.dev/chat) community
- 🌐 Check out [other community groups](https://qwik.dev/ecosystem/#community)

## Related Links

- [📚 Qwik Documentation](https://qwik.dev/)
- [💬 Discord Chat](https://qwik.dev/chat)
- [⭐️ Qwik GitHub](https://github.com/QwikDev/qwik)
- [🐦 @QwikDev](https://twitter.com/QwikDev)
- [⚡️ Vite](https://vitejs.dev/)
