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
const opening = createOriginal(selections, "主人公").scene.opening;
const continuation = "三浦灯は試作品を二つに分け、クリームの甘さと生地の厚さを一口ずつ確かめた。主人公は失敗した配合を見直し、二人で次の試作を始めた。";
const repeatCharacters = (count) => "あ".repeat(count);
const sections = (() => {
  const ten = repeatCharacters(20);
  const ketsuLength = 140 - countCharacters(`${opening}${continuation}${ten}`);
  return { ki: opening, sho: continuation, ten, ketsu: repeatCharacters(ketsuLength) };
})();

function savedVisit() {
  const original = createOriginal(selections, "主人公");
  const initial = { ...original, body: opening, count: countCharacters(opening) };
  const current = { ...initial, body: `${opening}\n\n${continuation}` };
  return {
    id: "11111111-1111-4111-8111-111111111111", code: "AB23456789", visitor_name: "遥",
    selections: JSON.stringify(selections), genre: "小説",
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

const encounterRequest = (studentCode) => new Request("https://app.invalid/api/visits/AB23456789", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ action: "encounter", studentCode })
});

test("choosing one student generates and saves the complete novel immediately", async (t) => {
  const row = savedVisit();
  row.visitor_name = "遥";
  row.revision = 1;
  row.final_story = null;
  row.finished_at = null;
  const original = createOriginal(selections, row.visitor_name, row.code);
  const visitorOpening = original.scene.opening;
  const initial = { ...original, count: countCharacters(visitorOpening), body: visitorOpening };
  row.original = JSON.stringify(original);
  row.current = JSON.stringify(initial);
  row.encounters = "[]";
  row.drafts = JSON.stringify([{ number: 1, story: initial }]);

  const student = {
    ...demoStudents[0],
    selections: { motivation: "inquiry", interest: "technology", action: "analytical", quality: "insight" }
  };
  const anonymousOpening = visitorOpening.replaceAll("遥", "主人公");
  const studentLine = "三浦灯は材料の分量を記録した。";
  const ten = repeatCharacters(20);
  const ketsuLength = 142 - countCharacters(`${anonymousOpening}${studentLine}${ten}`);
  const story = {
    ki: anonymousOpening,
    sho: studentLine,
    ten,
    ketsu: repeatCharacters(ketsuLength)
  };
  let novelPrompt = "";

  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      const request = JSON.parse(init.body);
      novelPrompt = request.contents[0].parts[0].text;
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        title: "二人で決めた甘さ", sections: story
      }) }] } }] });
    }
    assert.equal(parsed.hostname, "example.supabase.invalid");
    if (parsed.pathname === "/rest/v1/students") {
      return Response.json([{
        data: parsed.searchParams.get("code") === "eq.K01" ? student : demoStudents[1]
      }]);
    }
    assert.equal(parsed.pathname, "/rest/v1/visits");
    if (init.method === "PATCH") {
      Object.assign(row, JSON.parse(init.body));
      return Response.json([{ id: row.id }]);
    }
    if (parsed.searchParams.get("select") === "id,final_story") return Response.json([]);
    return Response.json([row]);
  });

  const response = await changeVisit(encounterRequest("K01"), row.code);
  assert.equal(response.status, 200);
  assert.ok(novelPrompt.includes(`Saved opening: ${anonymousOpening}`));
  assert.ok(novelPrompt.includes("Selected student: 三浦 灯"));
  const { visit, result } = await response.json();
  assert.equal(result, "finished");
  assert.equal(visit.final.body.split("\n\n").length, 4);
  assert.equal(visit.final.body.split("\n\n")[0], visitorOpening);
  assert.equal(countCharacters(visit.final.body), 140);
  assert.deepEqual(visit.encounters.map(({ code }) => code), ["K01"]);
  assert.equal(JSON.parse(row.final_story).body, visit.final.body);
  const secondSelection = await (await changeVisit(encounterRequest("K02"), row.code)).json();
  assert.equal(secondSelection.result, "finished");
  assert.deepEqual(secondSelection.visit.encounters.map(({ code }) => code), ["K01"]);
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
  assert.ok(countCharacters(visit.final.body) >= 140 && countCharacters(visit.final.body) <= 200);
  assert.ok(visit.final.body.includes(demoStudents[0].name.replace(/\s/gu, "")));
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
