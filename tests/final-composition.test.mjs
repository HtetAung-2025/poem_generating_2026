import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("the completed story retains illustration controls without video options", async () => {
  const bundle = await build({
    entryPoints: [new URL("../app/scene.tsx", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  });
  const ui = { exports: {} };
  new Function("module", "exports", "require", bundle.outputFiles[0].text)(
    ui, ui.exports, createRequire(import.meta.url),
  );
  const story = { title: "夜明けの窓", body: "新しい朝を迎えた。", count: 10, accent: "original", videoLines: [] };
  const visit = {
    code: "AB23456789", genre: "幻想文学", genreId: "magical", imageUrl: null, final: story,
    imageStatus: "pending", imageRetryable: true,
  };
  const html = renderToStaticMarkup(createElement(ui.exports.FinalComposition, { visit, onUpdate() {} }));
  assert.match(html, /この小説の挿絵をつくる/u);
  assert.ok(html.includes(`<p class="vertical-type">${story.title}</p>`));
  assert.doesNotMatch(html, /動画|Remotion|<video/iu);
});
