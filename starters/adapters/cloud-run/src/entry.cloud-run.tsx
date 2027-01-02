/*
 * WHAT IS THIS FILE?
 *
 * It's the entry point for the Google Cloud Run middleware when building for production.
 *
 * Learn more about the Cloud Run integration here:
 * - https://qwik.dev/docs/deployments/gcp-cloud-run/
 *
 */
import type { QwikManifest } from "@qwik.dev/core/optimizer";
import { getRequestEvent } from "@qwik.dev/router";
import {
  createQwikRouter,
  type PlatformNode,
} from "@qwik.dev/router/middleware/node";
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

declare global {
  type QwikRouterPlatform = PlatformNode;
}

/** The default headers used by helmet */
const DEFAULT_HEADERS = {
  "Content-Security-Policy": [
    `default-src 'self'`,
    `base-uri 'self'`,
    `font-src 'self' https: data:`,
    `form-action 'self'`,
    `frame-ancestors 'self'`,
    `img-src 'self' data:`,
    `object-src 'none'`,
    `script-src 'self'`,
    `script-src-attr 'none'`,
    `style-src 'self' https: 'unsafe-inline'`,
    `upgrade-insecure-requests`,
  ].join(";"),
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Origin-Agent-Cluster": "?1",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=15552000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-DNS-Prefetch-Control": "off",
  "X-Download-Options": "noopen",
  "X-Frame-Options": "SAMEORIGIN",
  "X-Permitted-Cross-Domain-Policies": "none",
  "X-XSS-Protection": "0",
};

const { router, staticFile } = createQwikRouter({
  render,
  getOrigin(req) {
    // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Forwarded-Proto
    const protocol = req.headers["x-forwarded-proto"] ?? "http";
    const host = req.headers["host"];
    return `${protocol}://${host}`;
  },
  getClientConn: (conn) => {
    const xForwardedFor = conn.headers["x-forwarded-for"];
    if (typeof xForwardedFor === "string") {
      return {
        ip: xForwardedFor.split(",").shift()?.trim(),
      };
    } else if (Array.isArray(xForwardedFor)) {
      return {
        ip: xForwardedFor.shift()?.trim(),
      };
    }
    return {
      ip: undefined,
    };
  },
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
  for (const header of Object.entries(DEFAULT_HEADERS)) {
    res.setHeader(...header);
  }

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

server.listen(process.env.PORT ?? 8080);
