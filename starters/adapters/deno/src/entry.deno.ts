/*
 * WHAT IS THIS FILE?
 *
 * It's the entry point for the Deno HTTP server when building for production.
 *
 * Learn more about the Deno integration here:
 * - https://qwik.dev/docs/deployments/deno/
 * - https://docs.deno.com/runtime/tutorials/http_server
 *
 */
import type { QwikManifest } from "@qwik.dev/core/optimizer";
import { getRequestEvent } from "@qwik.dev/router";
import { createQwikRouter } from "@qwik.dev/router/middleware/deno";
import { readFileSync } from "node:fs";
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

// Create the Qwik Router Deno middleware
const { router, staticFile } = createQwikRouter({
  render,
});

// Allow for dynamic port
const port = Number(Deno.env.get("PORT") ?? 3009);

/* eslint-disable */
console.log(`Server starter: http://localhost:${port}/app/`);

// Optional request-aware diagnostics for crashes that escape request boundaries.
// This does not prevent Deno from crashing, but it does provide better diagnostics.
// See Deno runtime event docs for error and unhandled rejection behavior.
globalThis.addEventListener("error", (event: ErrorEvent) => {
  const requestEv = getRequestEvent();
  if (requestEv) {
    console.error("Unhandled exception during request", {
      method: requestEv.method,
      url: requestEv.url.href,
      headersSent: requestEv.headersSent,
      error: event.error,
    });
    return;
  }

  console.error("Unhandled exception outside request", {
    error: event.error,
  });
});

globalThis.addEventListener(
  "unhandledrejection",
  (event: PromiseRejectionEvent) => {
    const requestEv = getRequestEvent();
    if (requestEv) {
      console.error("Unhandled rejection during request", {
        method: requestEv.method,
        url: requestEv.url.href,
        headersSent: requestEv.headersSent,
        reason: event.reason,
      });
      return;
    }

    console.error("Unhandled rejection outside request", {
      reason: event.reason,
    });
  },
);

Deno.serve({ port }, async (request: Request, info: any) => {
  const staticResponse = await staticFile(request);
  if (staticResponse?.ok) {
    const pathname = new URL(request.url).pathname;
    if (
      immutablePaths !== undefined &&
      (immutablePaths.has(pathname) ||
        /\/q-loader-[^/.]+\.[^/.]+\.json$/.test(pathname))
    ) {
      staticResponse.headers.set(
        "Cache-Control",
        "public, max-age=31536000, immutable",
      );
    }
  }
  if (staticResponse) {
    return staticResponse;
  }

  // Server-side render this request with Qwik Router
  return (await router(request, info))!;
});

declare const Deno: any;
