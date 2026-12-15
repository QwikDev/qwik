/*
 * WHAT IS THIS FILE?
 *
 * It's the entry point for the Express HTTP server when building for production.
 *
 * Learn more about Node.js server integrations here:
 * - https://qwik.dev/docs/deployments/node/
 *
 */
import type { QwikManifest } from "@qwik.dev/core/optimizer";
import { getRequestEvent } from "@qwik.dev/router";
import { createQwikRouter } from "@qwik.dev/router/middleware/node";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { posix } from "node:path";
import render from "./entry.ssr";

let immutablePaths: Set<string> | undefined;
try {
  const { assets, bundles } = JSON.parse(
    readFileSync(new URL("../dist/q-manifest.json", import.meta.url), "utf8"),
  ) as QwikManifest;
  const base = new URL(import.meta.env.BASE_URL, "http://localhost").pathname;
  // The manifest omits files copied from public/.
  immutablePaths = new Set([
    ...Object.keys(assets ?? {}).map((file) => posix.join(base, file)),
    ...Object.keys(bundles).map((file) =>
      posix.join(base, "build", file.replaceAll("\\", "/")),
    ),
  ]);
} catch {
  // Without the manifest, no file gets the one-year header.
}

// Allow for dynamic port
const PORT = process.env.PORT ?? 3004;

// Create the Qwik Router express middleware
const { router, staticFile } = createQwikRouter({
  render,
});

const server = createServer();

// Optional request-aware diagnostics for crashes that escape request boundaries.
// This does not prevent Node from crashing, but it does provide better diagnostics for uncaught exceptions.
// See the Node documentation to handle uncaught exceptions and unhandled rejections in your app.
process.on("uncaughtExceptionMonitor", (error, origin) => {
  const requestEv = getRequestEvent();
  if (requestEv) {
    console.error("Unhandled exception during request", {
      origin,
      method: requestEv.method,
      url: requestEv.url.href,
      headersSent: requestEv.headersSent,
      error,
    });
    return;
  }

  console.error("Unhandled exception outside request", { origin, error });
});

server.on("request", (req, res) => {
  let pathname: string;
  try {
    pathname = new URL(req.url ?? "/", "http://localhost").pathname;
  } catch {
    pathname = "";
  }
  const cacheImmutable =
    immutablePaths !== undefined &&
    (immutablePaths.has(pathname) ||
      /\/q-loader-[^/.]+\.[^/.]+\.json$/.test(pathname));
  if (cacheImmutable) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  }
  staticFile(req, res, () => {
    if (cacheImmutable && !res.headersSent) {
      res.removeHeader("Cache-Control");
    }
    router(req, res, () => {});
  });
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Node server listening on http://localhost:${PORT}`);
});
