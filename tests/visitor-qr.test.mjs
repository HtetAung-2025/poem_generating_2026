import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { visitorQr, visitorQrCode } from "../lib/visitor-qr.mjs";

const bundle = await build({
  entryPoints: [new URL("../app/scanning.tsx", import.meta.url).pathname],
  bundle: true, platform: "node", format: "cjs", write: false
});
const compiled = { exports: {} };
new Function("module", "exports", "require", bundle.outputFiles[0].text)(compiled, compiled.exports, createRequire(import.meta.url));

test("visitor QR contains approved fields and scans alongside old formats", () => {
  const visit = { code: "AB23456789", name: "遥", selections: { motivation: "inquiry" }, poem: "private" };
  const qr = visitorQr(visit);
  assert.deepEqual(JSON.parse(qr), {
    type: "kakushin-visitor", version: 1, code: visit.code, name: visit.name, selections: visit.selections
  });
  assert.equal(compiled.exports.readCode(qr, "session"), visit.code);
  assert.equal(compiled.exports.readCode("AB234-56789", "session"), visit.code);
  globalThis.window = { location: { origin: "https://app.invalid" } };
  try {
    assert.equal(compiled.exports.readCode("https://app.invalid/?view=second&code=AB23456789", "session"), visit.code);
    assert.equal(compiled.exports.readCode("https://other.invalid/?code=AB23456789", "session"), "");
  } finally { delete globalThis.window; }
  assert.equal(visitorQrCode('{"type":"kakushin-visitor","version":2,"code":"AB23456789"}'), "");
  assert.equal(compiled.exports.readCode("{broken", "session"), "");
});
