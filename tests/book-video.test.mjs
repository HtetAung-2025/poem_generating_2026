import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Exercise the real server code with a fake Cloudflare environment and fake
// Supabase HTTP responses. No network, provider, database, or media writes occur.
const bundle = await build({
  entryPoints: [new URL("../lib/visits-server.ts", import.meta.url).pathname],
  bundle: true, platform: "node", format: "cjs", write: false,
  plugins: [{
    name: "test-cloudflare-environment",
    setup(builder) {
      builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "env", namespace: "test-env" }));
      builder.onLoad({ filter: /.*/, namespace: "test-env" }, () => ({
        contents: `export const env = {
          SUPABASE_URL: "https://example.supabase.invalid",
          SUPABASE_SECRET_KEY: "test-only-secret",
          AGNES_API_KEY: "test-only-video-key"
        };`,
      }));
    },
  }],
});
const compiled = { exports: {} };
new Function("module", "exports", "require", bundle.outputFiles[0].text)(
  compiled, compiled.exports, createRequire(import.meta.url),
);
const { readBookEdition, readBookRemotionVideo, readBooks } = compiled.exports;
const bookId = "11111111-1111-4111-8111-111111111111";
const otherBookId = "22222222-2222-4222-8222-222222222222";
const visitorCode = "AB23456789";
const videoKey = `remotion-videos/${bookId}/story.mp4`;

function savedVisit(remotionVideo = { status: "completed", key: videoKey }) {
  return {
    id: bookId, code: visitorCode, selections: "{}", genre: "幻想文学", original: "null",
    encounters: "[]", current: "null", drafts: "[]", revision: 1, visitor_name: "遥",
    final_story: JSON.stringify({
      title: "窓辺の約束", body: "夜明けに窓を開いた。", count: 10,
      accent: "original", videoLines: [], remotionVideo,
    }),
    finished_at: Date.now(), video_status: "rendering", video_job: "agnes:test-job",
    video_started: 0, video_key: null, video_type: null,
  };
}

function storageMock(t, row, storageReply) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    calls.push({ url: parsed, init });
    if (parsed.pathname === "/rest/v1/visits") {
      assert.equal(parsed.searchParams.get("id"), `eq.${bookId}`);
      assert.ok(!init.method || init.method === "GET");
      return Response.json(row ? [row] : []);
    }
    if (parsed.pathname.startsWith("/storage/v1/object/authenticated/novel-videos/")) {
      assert.ok(storageReply, "No storage read should occur for this state.");
      return storageReply(init, parsed);
    }
    throw new Error(`Unexpected API request: ${parsed.origin}${parsed.pathname}`);
  });
  return calls;
}

test("opening a book exposes its saved video by book ID without a visitor credential or provider call", async (t) => {
  const calls = storageMock(t, savedVisit());
  const response = await readBookEdition(bookId);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.visit.remotionVideoStatus, "completed");
  assert.equal(data.visit.remotionVideoUrl, `/api/books/${bookId}/remotion-video`);
  assert.equal(data.visit.code, bookId);
  assert.ok(!JSON.stringify(data).includes(visitorCode));
  assert.equal(calls.length, 1);
});

test("the book video endpoint streams the saved MP4 and preserves byte ranges", async (t) => {
  const bytes = new Uint8Array(16).fill(7);
  storageMock(t, savedVisit(), (init, url) => {
    assert.ok(url.pathname.endsWith(videoKey));
    assert.equal(init.method, "GET");
    assert.equal(init.headers.get("Range"), "bytes=0-15");
    return new Response(bytes, { status: 206, headers: {
      "Content-Type": "video/mp4", "Content-Range": "bytes 0-15/1024", "Content-Length": "16",
    } });
  });
  const response = await readBookRemotionVideo(new Request(`https://app.invalid/api/books/${bookId}/remotion-video`, {
    headers: { Range: "bytes=0-15" },
  }), bookId);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("Content-Range"), "bytes 0-15/1024");
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
});

test("HEAD checks and downloads use the book identifier", async (t) => {
  storageMock(t, savedVisit(), (init) => {
    assert.equal(init.method, "HEAD");
    return new Response(null, { headers: { "Content-Type": "video/mp4", "Content-Length": "1024" } });
  });
  const response = await readBookRemotionVideo(new Request(`https://app.invalid/api/books/${bookId}/remotion-video?download=1`, {
    method: "HEAD",
  }), bookId);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Disposition"), `attachment; filename="remotion-${bookId}.mp4"`);
  assert.equal(await response.text(), "");
});

test("a book cannot stream a different visitor's video object", async (t) => {
  const calls = storageMock(t, savedVisit({ status: "completed", key: `remotion-videos/${otherBookId}/story.mp4` }));
  const edition = await (await readBookEdition(bookId)).json();
  assert.equal(edition.visit.remotionVideoUrl, null);
  const response = await readBookRemotionVideo(new Request("https://app.invalid/video"), bookId);
  assert.equal(response.status, 404);
  assert.equal(calls.length, 2);
});

test("queued videos expose progress without attempting to read an MP4", async (t) => {
  const calls = storageMock(t, savedVisit({ status: "pending", key: videoKey }));
  const edition = await (await readBookEdition(bookId)).json();
  assert.equal(edition.visit.remotionVideoStatus, "pending");
  assert.equal(edition.visit.remotionVideoUrl, null);
  const response = await readBookRemotionVideo(new Request("https://app.invalid/video"), bookId);
  assert.equal(response.status, 404);
  assert.equal(calls.length, 2);
});

test("a missing book has no edition or video", async (t) => {
  storageMock(t, null);
  assert.equal((await readBookEdition(bookId)).status, 404);
  assert.equal((await readBookRemotionVideo(new Request("https://app.invalid/video"), bookId)).status, 404);
});

test("the bookshelf selects the original record needed to preserve its saved genre", async (t) => {
  const row = savedVisit();
  row.genre = "以前のジャンル表記";
  row.original = JSON.stringify({ scene: { genre: { id: "magical" } } });
  t.mock.method(globalThis, "fetch", async (url) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, "/rest/v1/visits");
    assert.ok(parsed.searchParams.get("select").split(",").includes("original"));
    return Response.json([row]);
  });
  const response = await readBooks(new Request("https://app.invalid/api/books", {
    headers: { "X-Visitor-Code": visitorCode },
  }));
  const data = await response.json();
  assert.equal(data.books[0].genreId, "magical");
  assert.equal(data.ownBookId, bookId);
  assert.ok(!JSON.stringify(data).includes(visitorCode));
});

test("the cover displays the saved Japanese title as real page text", async () => {
  const uiBundle = await build({
    entryPoints: [new URL("../app/scene.tsx", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  });
  const ui = { exports: {} };
  new Function("module", "exports", "require", uiBundle.outputFiles[0].text)(
    ui, ui.exports, createRequire(import.meta.url),
  );
  const title = "夜明けの窓辺で交わした約束。";
  const html = renderToStaticMarkup(createElement(ui.exports.Reading, {
    story: { title, body: "遥は新しい朝を迎えた。", count: 12, accent: "original", videoLines: [] },
    visit: { code: bookId, genre: "幻想文学", genreId: "magical", imageUrl: null },
    stage: "完成した小説", final: true,
  }));
  assert.match(html, /class="reading-cover-title"/u);
  assert.ok(html.includes(`<p class="vertical-type">${title}</p>`));
});

test("the book player renders saved-video controls and meaningful waiting or empty states", async () => {
  const uiBundle = await build({
    entryPoints: [new URL("../app/book-video.tsx", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  });
  const ui = { exports: {} };
  new Function("module", "exports", "require", uiBundle.outputFiles[0].text)(
    ui, ui.exports, createRequire(import.meta.url),
  );
  function html(status, url = null, story = undefined) {
    return renderToStaticMarkup(createElement(ui.exports.BookVideo, {
      bookId, poster: `/api/books/${bookId}/cover`, story, initial: {
        remotionVideoStatus: status, remotionVideoMessage: null, remotionVideoUrl: url,
      },
    }));
  }
  const ready = html("completed", `/api/books/${bookId}/remotion-video`);
  assert.match(ready, /<video[^>]+controls=""/u);
  assert.match(ready, /preload="metadata"/u);
  assert.match(ready, /remotion-video\?download=1/u);
  assert.doesNotMatch(ready, /autoplay/iu);
  const pending = html("pending");
  assert.match(pending, /動画の順番を待っています/u);
  assert.match(pending, /<progress/u);
  assert.doesNotMatch(pending, /<video/u);
  const empty = html("idle");
  assert.match(empty, /まだ動画がありません/u);
  assert.doesNotMatch(empty, /<video|<progress/u);
  const story = { title: "窓辺の約束", body: "窓を開いた。", count: 7, accent: "original", videoLines: [] };
  for (const state of ["pending", "rendering", "failed", "unavailable", "idle"]) {
    assert.match(html(state, null, story), /今すぐ物語動画を見る/u);
  }
  assert.doesNotMatch(html("completed", `/api/books/${bookId}/remotion-video`, story), /今すぐ物語動画を見る/u);
});
