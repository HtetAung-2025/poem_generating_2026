import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [new URL("../lib/visits-server.ts", import.meta.url).pathname],
  bundle: true, platform: "node", format: "cjs", write: false,
  plugins: [{
    name: "test-cloudflare-environment",
    setup(builder) {
      builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "env", namespace: "test-env" }));
      builder.onLoad({ filter: /.*/, namespace: "test-env" }, () => ({ contents: "export const env = {};" }));
    }
  }]
});
const compiled = { exports: {} };
new Function("module", "exports", "require", bundle.outputFiles[0].text)(
  compiled, compiled.exports, createRequire(import.meta.url)
);

test("video and retired novel generation actions are rejected", async () => {
  for (const [action, expected] of [["generate-video", 400], ["generate-image", 410], ["start", 410]]) {
    const request = new Request("https://app.invalid/api/visits/AB23456789", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action })
    });
    assert.equal((await compiled.exports.changeVisit(request)).status, expected);
  }
});
