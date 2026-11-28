import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { build } from "esbuild";
import { countCharacters, createOriginal } from "../lib/story.mjs";
import { demoStudents } from "../lib/story-data.mjs";

// Run the real finish handler against fake storage and Gemini. These tests do
// not use credentials, make network requests, or change existing novels.
const bundle = await build({
  entryPoints: [new URL("../lib/visits-server.ts", import.meta.url).pathname],
  bundle: true, platform: "node", format: "cjs", write: false,
  plugins: [{
    name: "test-cloudflare-environment",
    setup(builder) {
      builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "env", namespace: "test-env" }));
      builder.onLoad({ filter: /.*/, namespace: "test-env" }, () => ({ contents: `export const env = {
        SUPABASE_URL: "https://example.supabase.invalid", SUPABASE_SECRET_KEY: "test-only-secret",
        GEMINI_API_KEY: "test-only-gemini-key"
      };` }));
    }
  }]
});
const compiled = { exports: {} };
new Function("module", "exports", "require", bundle.outputFiles[0].text)(
  compiled, compiled.exports, createRequire(import.meta.url)
);
const { changeVisit, readVisit, readBookEdition, readBooks } = compiled.exports;

const selections = { motivation: "inquiry", interest: "culture", action: "observe", quality: "empathy" };
const opening = "祖母の店を閉じる夜、主人公は返すはずの鍵を握ったまま、戸口に残された空の湯呑みを見つめていた。";
const continuation = "三浦灯が見せた消えかけた看板の裏には、毎晩違う人が書いた日付があり、主人公は店を離れられずにいた。";
const sections = {
  ki: opening, sho: continuation,
  ten: "日付は閉店を惜しむ印ではなく、病気の祖母の代わりに誰かが店を開けた記録だった。最後には、明日の日付と空欄があった。",
  ketsu: "主人公は鍵を返す手を止め、空欄に自分の名前を書いた。翌朝、戸口に椅子を一脚出すと、あの湯呑みを両手で包む人が来た。"
};

function savedVisit() {
  const original = createOriginal(selections, "遥");
  const initial = { ...original, body: opening, count: countCharacters(opening) };
  const current = { ...initial, body: `${opening}\n\n${continuation}` };
  return {
    id: "11111111-1111-4111-8111-111111111111", code: "AB23456789", visitor_name: "遥",
    selections: JSON.stringify(selections), genre: original.scene.genre.label,
    original: JSON.stringify(original), current: JSON.stringify(current),
    encounters: JSON.stringify([demoStudents[0]]),
    drafts: JSON.stringify([{ number: 1, story: initial }, { number: 2, story: current }]),
    revision: 2, final_story: null, finished_at: null, video_status: "idle",
    video_job: null, video_started: null, video_key: null, video_type: null
  };
}

function fakeServices(t, row, reply) {
  let generationCalls = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      generationCalls++;
      const request = JSON.parse(init.body);
      const context = request.contents[0].parts[0].text;
      assert.ok(context.includes(`Saved opening: ${opening}`));
      assert.ok(context.includes(`Current novel: ${opening}\n\n${continuation}`));
      assert.ok(!context.includes("遥"));
      assert.ok(!context.includes("常連たちがいた"), "The template's resolution must not replace the actual draft.");
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] });
    }
    assert.equal(parsed.hostname, "example.supabase.invalid");
    assert.equal(parsed.pathname, "/rest/v1/visits");
    if (init.method === "PATCH") {
      assert.equal(parsed.searchParams.get("revision"), `eq.${row.revision}`);
      Object.assign(row, JSON.parse(init.body));
      return Response.json([{ id: row.id }]);
    }
    return Response.json(parsed.searchParams.get("select") === "id,final_story" ? [] : [row]);
  });
  return () => generationCalls;
}

const finishRequest = () => new Request("https://app.invalid/api/visits/AB23456789", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "finish" })
});

test("finishing uses the actual draft, saves all four stages, and reuses a completed novel", async (t) => {
  const row = savedVisit();
  const generationCalls = fakeServices(t, row, { title: "明日の空欄", sections });
  const response = await changeVisit(finishRequest(), row.code);
  assert.equal(response.status, 200);
  const { visit } = await response.json();
  const expected = Object.values(sections).join("\n\n");
  assert.equal(visit.final.body, expected);
  assert.equal(visit.final.count, countCharacters(expected));
  assert.ok(visit.final.videoLines.every((line) => expected.includes(line)));
  assert.equal("remotionVideo" in JSON.parse(row.final_story), false);
  assert.equal("videoStatus" in visit, false);
  assert.equal(JSON.parse(row.final_story).body, expected);
  const second = await (await changeVisit(finishRequest(), row.code)).json();
  assert.equal(second.visit.final.body, expected);
  assert.equal(generationCalls(), 1);
});

test("an invalid Gemini turn falls back to a complete four-paragraph manuscript", async (t) => {
  const row = savedVisit();
  fakeServices(t, row, { title: "明日の空欄", sections: { ...sections, ten: "" } });
  t.mock.method(console, "error", () => {});
  const response = await changeVisit(finishRequest(), row.code);
  assert.equal(response.status, 200);
  const { visit } = await response.json();
  assert.equal(visit.final.body.split("\n\n").length, 4);
  assert.ok(visit.final.count >= 140 && visit.final.count <= 300);
  assert.ok(visit.final.body.includes(demoStudents[0].source.motif));
  assert.equal("remotionVideo" in JSON.parse(row.final_story), false);
});

test("legacy video jobs are not polled or exposed when reading a finished novel", async (t) => {
  const row = savedVisit();
  row.video_status = "rendering";
  row.video_job = "agnes:old-job";
  row.final_story = JSON.stringify({
    title: "保存した小説", body: opening, count: countCharacters(opening), accent: "original",
    videoLines: [], remotionVideo: { status: "pending", jobId: "old-job" },
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    calls++;
    assert.equal(new URL(url).pathname, "/rest/v1/visits");
    assert.ok(!init.method || init.method === "GET");
    return Response.json([row]);
  });
  const visit = await (await readVisit(row.code)).json();
  const edition = await (await readBookEdition(row.id)).json();
  assert.equal(visit.visit.final.title, "保存した小説");
  assert.equal(edition.visit.final.title, "保存した小説");
  assert.equal("videoStatus" in visit.visit, false);
  assert.equal("remotionVideoStatus" in edition.visit, false);
  assert.equal(calls, 2);
  assert.ok(JSON.parse(row.final_story).remotionVideo);
});

test("video generation actions are rejected", async () => {
  const request = new Request("https://app.invalid/api/visits/AB23456789", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "generate-video" }),
  });
  assert.equal((await changeVisit(request, "AB23456789")).status, 400);
});

test("the bookshelf preserves saved genres without exposing visitor codes", async (t) => {
  const row = savedVisit();
  row.genre = "以前のジャンル表記";
  row.original = JSON.stringify({ scene: { genre: { id: "magical" } } });
  row.final_story = JSON.stringify({ title: "保存した小説", body: opening, count: 10, accent: "original", videoLines: [] });
  t.mock.method(globalThis, "fetch", async (url) => {
    const parsed = new URL(url);
    assert.ok(parsed.searchParams.get("select").split(",").includes("original"));
    return Response.json([row]);
  });
  const data = await (await readBooks(new Request("https://app.invalid/api/books", {
    headers: { "X-Visitor-Code": row.code },
  }))).json();
  assert.equal(data.books[0].genreId, "magical");
  assert.equal(data.ownBookId, row.id);
  assert.ok(!JSON.stringify(data).includes(row.code));
});
