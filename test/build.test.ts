import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { build } from "vite";
import { contentSecurityPolicy } from "../vite.config.ts";

const root = resolve(import.meta.dirname, "..");

test("the built page forbids network requests through its CSP", async () => {
  const result = await build({ root, logLevel: "silent", build: { write: false } });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((bundle) =>
    "output" in bundle ? bundle.output : []
  );
  const page = outputs.find((chunk) => chunk.fileName === "index.html");
  assert.ok(page && page.type === "asset", "the build must emit index.html");
  const html = String(page.source);

  assert.match(contentSecurityPolicy, /(?:^|; )connect-src 'none'(?:;|$)/u);
  const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/u);
  assert.ok(meta, "index.html must carry the CSP meta tag");
  // Vite escapes the quotes in attribute values; the browser reads the decoded policy.
  assert.equal(meta[1]?.replaceAll("&#39;", "'"), contentSecurityPolicy);
  // A meta CSP applies only to what follows it, so it must come before any script or stylesheet.
  assert.ok(
    html.indexOf("Content-Security-Policy") < html.search(/<script|<link rel="stylesheet"/u)
  );
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/u, "no inline scripts in the built page");

  // Every emitted script must stay free of network APIs. Files from public/ are copied only when
  // the build writes to disk, so privacy:scan checks them instead.
  for (const output of outputs) {
    if (!/\.m?js$/u.test(output.fileName)) continue;
    const code =
      output.type === "chunk"
        ? output.code
        : typeof output.source === "string"
          ? output.source
          : new TextDecoder().decode(output.source);
    assert.doesNotMatch(
      code,
      /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/u,
      output.fileName
    );
  }
});
