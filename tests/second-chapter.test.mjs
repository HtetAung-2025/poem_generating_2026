import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { build } from "esbuild";
import { categories, demoStudents, students } from "../lib/story-data.mjs";
import { secondChapterCandidates, temporaryStudent } from "../lib/second-chapter.mjs";
import { studentCategories, validStudentSelections } from "../lib/student-profiles.mjs";

const profiles = students.slice(0, 3).map((student) => ({ ...temporaryStudent(student), selectionsTemporary: false }));
profiles[0].selections = { motivation: "inquiry", interest: "story", action: "observant", quality: "insight" };

test("the local migration preserves existing visit data", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of ["0000_visits.sql", "0001_booth_books.sql"]) {
      db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    }
    db.prepare(`INSERT INTO visits (id, code, creation_key, selections, genre, original, encounters, current, final_story)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("id", "AB23456789", "key", "{}", "human", "null", "[]", "null", '{"title":"existing"}');
    db.exec(readFileSync(new URL("../drizzle/0002_second_chapter.sql", import.meta.url), "utf8"));
    const visit = db.prepare("SELECT final_story, second_chapter FROM visits WHERE id = ?").get("id");
    assert.equal(visit.final_story, '{"title":"existing"}');
    assert.equal(visit.second_chapter, null);
  } finally { db.close(); }
});

test("recommendations match visitor traits, diversify students, and do not assign a genre", () => {
  const visitor = demoStudents[0].selections;
  const result = secondChapterCandidates(visitor, profiles);
  assert.equal(result.length, 3);
  assert.ok(result.some(({ studentCode }) => studentCode === "K02"));
  assert.equal(new Set(result.map(({ selections }) => selections.action)).size, 3);
  assert.equal(new Set(result.map(({ selections }) => selections.quality)).size, 3);
  for (const candidate of result) {
    assert.equal(candidate.studentBooth, profiles.find(({ code }) => code === candidate.studentCode).booth);
    assert.equal(candidate.story.sections.length, 4);
    const length = [...candidate.story.sections.join("\n\n").replace(/\s/gu, "")].length;
    assert.ok(length >= 140 && length <= 200);
    assert.ok(candidate.reason && candidate.profileIntroduction && candidate.story.title);
    assert.match(candidate.profileIntroduction, /原動力に/u);
    assert.match(candidate.profileIntroduction, /持ち味として生かす学生です/u);
    assert.match(candidate.story.sections.join(""), /文化祭|作者|展示/u);
    assert.doesNotMatch(candidate.story.sections.join(""), /光|山|海|夜|星|風/u);
  }
  assert.equal(secondChapterCandidates(visitor, [profiles[0], { ...profiles[1], selectionsTemporary: true }]).length, 1);
  assert.throws(() => secondChapterCandidates({ ...visitor, extra: "invalid" }, students));
});

test("recommendations choose random candidates without repeating action patterns or qualities", () => {
  const visitor = demoStudents[0].selections;
  const pool = students.map(temporaryStudent);
  const first = secondChapterCandidates(visitor, pool, true, () => 0);
  const second = secondChapterCandidates(visitor, pool, true, () => 0.999999);
  for (const result of [first, second]) {
    assert.equal(result.length, 3);
    assert.equal(new Set(result.map(({ selections }) => selections.action)).size, 3);
    assert.equal(new Set(result.map(({ selections }) => selections.quality)).size, 3);
  }
  assert.notDeepEqual(first.map(({ studentCode }) => studentCode), second.map(({ studentCode }) => studentCode));
});

test("all visitor action choices and student qualities fit the hard text limit", () => {
  for (const [action] of categories.find((category) => category.id === "action").choices) {
    for (const [quality] of studentCategories.find((category) => category.id === "quality").choices) {
      const student = { ...profiles[0], selections: { ...profiles[0].selections, quality } };
      const result = secondChapterCandidates({ ...demoStudents[0].selections, action }, [student]);
      assert.ok(result.every(({ story }) => {
        const length = [...story.sections.join("\n\n").replace(/\s/gu, "")].length;
        return length >= 140 && length <= 200;
      }));
    }
  }
});

test("temporary student profiles use PDF categories and are excluded by default", () => {
  const temporary = temporaryStudent(students[3]);
  assert.equal(temporary.selectionsTemporary, true);
  const generated = students.map(temporaryStudent);
  assert.ok(generated.every((student) => validStudentSelections(student.selections)));
  for (const { id, choices } of studentCategories) {
    assert.deepEqual(new Set(generated.map((student) => student.selections[id])), new Set(choices.map(([value]) => value)));
  }
  assert.deepEqual(Object.keys(temporary).sort(), ["booth", "code", "name", "selections", "selectionsTemporary"]);
  assert.equal(secondChapterCandidates(demoStudents[0].selections, [temporary]).length, 0);
  assert.equal(secondChapterCandidates(demoStudents[0].selections, [temporary], true)[0].temporary, true);
});

test("every student PDF option can be recommended and reflected in a valid story", () => {
  for (const { id, choices } of studentCategories) {
    for (const [value] of choices) {
      const student = { ...profiles[0], selections: { ...profiles[0].selections, [id]: value } };
      const [candidate] = secondChapterCandidates(demoStudents[0].selections, [student]);
      assert.ok(candidate);
      assert.doesNotMatch(`${candidate.reason}${candidate.story.sections.join("")}`, /undefined/u);
      const length = [...candidate.story.sections.join("\n\n").replace(/\s/gu, "")].length;
      assert.ok(length >= 140 && length <= 200);
    }
  }
  assert.equal(validStudentSelections({ ...demoStudents[0].selections, action: "observe" }), false);
});

test("the reception pass points to the second chapter without changing the legacy pass", async () => {
  const uiBundle = await build({
    entryPoints: [new URL("../app/experience-parts.tsx", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  });
  const ui = { exports: {} };
  const require = createRequire(import.meta.url);
  new Function("module", "exports", "require", uiBundle.outputFiles[0].text)(ui, ui.exports, require);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const visit = { code: "AB23456789", selections: demoStudents[0].selections };
  const reception = renderToStaticMarkup(React.createElement(ui.exports.VisitPass, { visit, destination: "second" }));
  const legacy = renderToStaticMarkup(React.createElement(ui.exports.VisitPass, { visit }));
  assert.match(reception, /view=second&amp;code=AB23456789/u);
  assert.match(legacy, /view=booth&amp;code=AB23456789/u);
});

const bundle = await build({
  entryPoints: [new URL("../lib/visits-server.ts", import.meta.url).pathname],
  bundle: true, platform: "node", format: "cjs", write: false,
  plugins: [{
    name: "test-environment",
    setup(builder) {
      builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "env", namespace: "env" }));
      builder.onLoad({ filter: /.*/, namespace: "env" }, () => ({
        contents: `export const env = globalThis.__chapterTestEnv;`
      }));
    },
  }],
});
const compiled = { exports: {} };
globalThis.__chapterTestEnv = { SUPABASE_URL: "https://example.supabase.invalid", SUPABASE_SECRET_KEY: "test-only" };
new Function("module", "exports", "require", bundle.outputFiles[0].text)(
  compiled, compiled.exports, createRequire(import.meta.url),
);
const { readSecondChapter, createSecondChapter, generateSecondChapterImage, readSecondChapterImage,
  generateSecondChapterPoem, readGalleryBooks, readGallerySecondChapter, readGallerySecondChapterCover } = compiled.exports;
const code = "AB23456789";
const fillSection = (text, length) => text + "あ".repeat(length - [...text].length);
const geminiResponse = {
  title: "窓辺の手紙",
  sections: {
    ki: fillSection("僕は古い手紙を拾った。", 35),
    sho: fillSection("隣の人が文字をたどった。", 35),
    ten: fillSection("それは自分への約束だった。", 35),
    ketsu: fillSection("二人は窓を開けた。", 35),
  },
};
const row = {
  id: "11111111-1111-4111-8111-111111111111", code, visitor_name: "遥", selections: JSON.stringify(demoStudents[0].selections),
  genre: "", original: "null", current: "null", encounters: "[]", drafts: "[]", revision: 1,
  final_story: JSON.stringify({ title: "前の小説", body: "前の物語", count: 4, accent: "original", videoLines: [] }),
  second_chapter: null, finished_at: 1, video_status: "idle",
};

test("gallery combines completed chapters in completion order without exposing reception codes", async (t) => {
  const first = { ...row, finished_at: 100, second_chapter: JSON.stringify({
    title: "第二章", genreId: "magical", studentCode: "K01", studentName: "学生", sections: ["本文"],
    completedAt: 200, illustration: { status: "ready", key: `ai-images/${row.id}/cover.jpg` }
  }) };
  const generating = { ...row, id: "22222222-2222-4222-8222-222222222222", code: "BC23456789",
    final_story: null, second_chapter: JSON.stringify({ kind: "generating", job: "job", started: 300 }) };
  t.mock.method(globalThis, "fetch", async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith("/storage/")) return new Response("image", { headers: { "Content-Type": "image/jpeg" } });
    assert.equal(parsed.pathname, "/rest/v1/visits");
    return Response.json(parsed.searchParams.has("id") ? [first] : [first, generating]);
  });
  const response = await readGalleryBooks(new Request("https://app.invalid", { headers: { "X-Visitor-Code": code } }));
  const data = await response.json();
  assert.equal(data.ownBookId, row.id);
  assert.deepEqual(data.books.map((book) => book.title), ["第二章", "前の小説"]);
  assert.deepEqual(data.books.map((book) => book.number), [2, 1]);
  assert.equal(data.books[0].coverUrl, `/api/books/${row.id}/second-chapter/cover`);
  assert.equal(data.books[0].chapter, "second");
  assert.ok(!JSON.stringify(data).includes(code));
  const edition = await (await readGallerySecondChapter(row.id)).json();
  assert.equal(edition.visit.final.body, "本文");
  assert.equal(edition.visit.imageUrl, data.books[0].coverUrl);
  assert.equal(edition.visit.code, row.id);
  assert.equal((await readGallerySecondChapterCover(new Request("https://app.invalid"), row.id)).status, 200);
});

test("gallery fetches additional Supabase pages before choosing the newest works", async (t) => {
  const generating = { ...row, final_story: null, second_chapter: JSON.stringify({ kind: "generating", job: "job", started: 1 }) };
  const latest = { ...row, final_story: null, second_chapter: JSON.stringify({
    title: "最新の小説", genreId: "magical", studentCode: "K01", studentName: "学生",
    sections: ["本文"], completedAt: 123
  }) };
  const offsets = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const offset = Number(new URL(url).searchParams.get("offset"));
    offsets.push(offset);
    return Response.json(offset === 0 ? Array.from({ length: 500 }, () => generating) : [latest]);
  });
  const data = await (await readGalleryBooks(new Request("https://app.invalid"))).json();
  assert.deepEqual(offsets, [0, 500]);
  assert.deepEqual(data.books.map((book) => book.title), ["最新の小説"]);
});

test("gallery reads both kinds of saved work from local D1", async (t) => {
  const db = new DatabaseSync(":memory:");
  for (const file of ["0000_visits.sql", "0001_booth_books.sql", "0002_second_chapter.sql"]) {
    db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  db.prepare(`INSERT INTO visits (id, code, creation_key, selections, genre, original, encounters, current,
    visitor_name, final_story, finished_at, second_chapter) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    row.id, code, "key", "{}", "哲学", "null", "[]", "null", "来場者", row.final_story, 100,
    JSON.stringify({ title: "新しい小説", genreId: "magical", studentCode: "K01", studentName: "学生",
      sections: ["本文"], completedAt: 200 })
  );
  const env = globalThis.__chapterTestEnv;
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = env;
  delete env.SUPABASE_URL;
  delete env.SUPABASE_SECRET_KEY;
  env.DB = { prepare: (sql) => ({ all: async () => ({ results: db.prepare(sql).all() }) }) };
  t.after(() => {
    env.SUPABASE_URL = SUPABASE_URL;
    env.SUPABASE_SECRET_KEY = SUPABASE_SECRET_KEY;
    delete env.DB;
    db.close();
  });
  const data = await (await readGalleryBooks(new Request("https://app.invalid"))).json();
  assert.deepEqual(data.books.map((book) => book.title), ["新しい小説", "前の小説"]);
});

test("chapter creation keeps the existing novel and subsequent reads restore the chapter", async (t) => {
  const current = { ...row };
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  const opening = {
    title: "カレーの記憶",
    sections: [
      "僕は、食堂を閉める前にカレーライスの味が変わったことに気づいた。",
      "作り直しても記憶の味にならず、店を継ぐか迷って手が止まった。返事の期限も迫っていた。"
    ]
  };
  const completed = {
    title: "二人の味",
    sections: {
      ki: opening.sections[0], sho: opening.sections[1],
      ten: geminiResponse.sections.ten, ketsu: geminiResponse.sections.ketsu
    }
  };
  let generationCalls = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      generationCalls++;
      const request = JSON.parse(init.body);
      const requiredSections = request.generationConfig.responseSchema.properties.sections.required;
      const prompt = request.contents[0].parts[0].text;
      if (requiredSections.length === 2) {
        assert.match(prompt, /好きな食べ物: 「カレーライス」/u);
        assert.doesNotMatch(prompt, /飲み物|果物/u);
        return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
          title: opening.title,
          sections: { ki: opening.sections[0], sho: opening.sections[1] }
        }) }] } }] });
      }
      assert.deepEqual(requiredSections, ["ki", "sho", "ten", "ketsu"]);
      assert.match(prompt, /Student choices:/u);
      assert.match(prompt, /持ち味:/u);
      assert.match(prompt, /好きな食べ物: 「カレーライス」/u);
      assert.match(prompt, /Saved opening:[\s\S]*カレーライス/u);
      assert.doesNotMatch(prompt, /飲み物|果物|Genre:/u);
      assert.ok(!prompt.includes(row.visitor_name));
      assert.ok(!prompt.includes(code));
      assert.ok(!prompt.includes(profiles[0].name));
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(completed) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/students") return Response.json(profiles.map((data) => ({ data })));
    assert.equal(parsed.pathname, "/rest/v1/visits");
    if (init.method === "PATCH") {
      assert.equal(parsed.searchParams.get("revision"), `eq.${current.revision}`);
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const invalidFood = await createSecondChapter(new Request("https://app.invalid", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stage: "opening", food: "好".repeat(41) })
  }), code);
  assert.equal(invalidFood.status, 400);
  const openingResponse = await createSecondChapter(new Request("https://app.invalid", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stage: "opening", food: "カレーライス" })
  }), code);
  assert.deepEqual((await openingResponse.json()).opening, opening);
  const recommendation = await readSecondChapter(new Request(`https://app.invalid/?recommend=1`), code);
  const candidates = (await recommendation.json()).candidates;
  assert.equal(candidates.length, 3);
  assert.ok(candidates.every(({ profileIntroduction }) => /思考|持ち味/u.test(profileIntroduction)));
  const create = () => createSecondChapter(new Request("https://app.invalid", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      stage: "complete", studentCode: candidates[0].studentCode, food: "カレーライス", opening
    })
  }), code);
  const first = await (await create()).json();
  const expectedBooth = profiles.find(({ code }) => code === candidates[0].studentCode).booth;
  assert.equal(first.chapter.studentBooth, expectedBooth);
  assert.equal(JSON.parse(current.second_chapter).studentBooth, expectedBooth);
  assert.deepEqual(JSON.parse(current.second_chapter).studentSelections, candidates[0].selections);
  assert.equal(Object.hasOwn(first.chapter, "studentSelections"), false);
  assert.equal(Object.hasOwn(first.chapter, "genreId"), false);
  assert.equal(first.chapter.title, completed.title);
  assert.deepEqual(first.chapter.sections, Object.values(completed.sections));
  assert.equal(current.final_story, row.final_story);
  assert.ok(JSON.parse(current.second_chapter).completedAt > 0);
  const read = await (await readSecondChapter(new Request("https://app.invalid"), code)).json();
  assert.deepEqual(read.chapter, first.chapter);
  assert.deepEqual((await (await create()).json()).chapter, first.chapter);
  assert.equal(generationCalls, 2);
});

test("previously saved chapters look up the actual student booth", async (t) => {
  const oldChapter = {
    studentCode: "K01", studentName: "学生", title: "物語", sections: ["本文"]
  };
  t.mock.method(globalThis, "fetch", async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === "/rest/v1/students") {
      assert.equal(parsed.searchParams.get("code"), "eq.K01");
      return Response.json([{ data: { ...profiles[0], booth: "42" } }]);
    }
    return Response.json([{ ...row, second_chapter: JSON.stringify(oldChapter) }]);
  });
  const response = await readSecondChapter(new Request("https://app.invalid"), code);
  assert.equal((await response.json()).chapter.studentBooth, "42");
});

test("poem generation saves once and preserves the novel and concurrent cover updates", async (t) => {
  const poemText = "小さな約束を手のひらに\n今日の続きを歩いてゆく\n明日の椅子をひとつ置こう";
  const original = {
    studentCode: "K01", studentName: "学生", studentBooth: "01", studentSelections: profiles[0].selections,
    title: "物語", sections: ["小さな約束を交わした。", "二人は椅子を並べた。"]
  };
  const current = { ...row, second_chapter: JSON.stringify(original) };
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  let release;
  let started;
  const waiting = new Promise((resolve) => { release = resolve; });
  const called = new Promise((resolve) => { started = resolve; });
  let generations = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      generations++;
      const prompt = JSON.parse(init.body).contents[0].parts[0].text;
      assert.match(prompt, /友達と自転車で帰った/u);
      assert.match(prompt, /選ばれた学生のプロフィール: 原動力: 探究、興味・関心: 物語・世界観、思考・行動パターン: 観察型、持ち味: 洞察/u);
      assert.doesNotMatch(prompt, /二人は椅子を並べた/u);
      started();
      await waiting;
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lines: poemText.split("\n") }) }] } }] });
    }
    assert.notEqual(parsed.pathname, "/rest/v1/students");
    if (init.method === "PATCH") {
      if (parsed.searchParams.get("revision") !== `eq.${current.revision}`) return Response.json([]);
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const first = generateSecondChapterPoem(code, "友達と自転車で帰った");
  await called;
  const concurrent = await (await generateSecondChapterPoem(code)).json();
  assert.equal(concurrent.chapter.poem.status, "generating");
  const stored = JSON.parse(current.second_chapter);
  current.second_chapter = JSON.stringify({ ...stored, illustration: { status: "failed", message: "cover" } });
  current.revision++;
  release();
  const response = await (await first).json();
  assert.equal(response.chapter.poem.text, poemText);
  const saved = JSON.parse(current.second_chapter);
  assert.deepEqual(saved.sections, original.sections);
  assert.equal(saved.illustration.message, "cover");
  assert.equal(saved.poem.text, poemText);
  assert.doesNotMatch(current.second_chapter, /友達と自転車で帰った/u);
  const restored = await (await readSecondChapter(new Request("https://app.invalid"), code)).json();
  assert.equal(restored.chapter.poem.text, poemText);
  await generateSecondChapterPoem(code);
  assert.equal(generations, 1);
});

test("poem memory rejects invalid input without calling Gemini", async () => {
  assert.equal((await generateSecondChapterPoem(code, "あ".repeat(121))).status, 400);
  assert.equal((await generateSecondChapterPoem(code, { text: "思い出" })).status, 400);
  assert.equal((await generateSecondChapterPoem(code, "思い出\u0000")).status, 400);
});

test("poem generation reports a missing legacy profile without modifying the chapter", async (t) => {
  const chapter = { studentCode: "K01", studentName: "学生", studentBooth: "01", title: "物語", sections: ["本文"] };
  const current = { ...row, second_chapter: JSON.stringify(chapter) };
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.pathname === "/rest/v1/students") return Response.json([]);
    assert.equal(parsed.pathname, "/rest/v1/visits");
    assert.notEqual(init.method, "PATCH");
    return Response.json([current]);
  });
  const result = await generateSecondChapterPoem(code, "思い出");
  assert.equal(result.status, 409);
  assert.match((await result.json()).error, /学生のプロフィール/u);
  assert.deepEqual(JSON.parse(current.second_chapter), chapter);
});

test("legacy temporary chapters use their temporary profile, not a later registered one", async (t) => {
  const current = { ...row, second_chapter: JSON.stringify({
    studentCode: "K01", studentName: "学生", studentBooth: "01", temporary: true, title: "物語", sections: ["本文"]
  }) };
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      const prompt = JSON.parse(init.body).contents[0].parts[0].text;
      const temporary = temporaryStudent(students[0]).selections;
      for (const { id, label, choices } of studentCategories) {
        assert.ok(prompt.includes(`${label}: ${choices.find(([key]) => key === temporary[id])[1]}`));
      }
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        lines: ["帰り道を歩く", "声が重なる", "同じ速さで"]
      }) }] } }] });
    }
    assert.notEqual(parsed.pathname, "/rest/v1/students");
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  assert.equal((await generateSecondChapterPoem(code, "帰り道")).status, 200);
});

test("poem route forwards the chosen memory and rejects malformed JSON", async (t) => {
  const routeBundle = await build({
    entryPoints: [new URL("../app/api/visits/[code]/second-chapter/poem/route.ts", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", write: false,
    plugins: [{
      name: "test-environment",
      setup(builder) {
        builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "env", namespace: "env" }));
        builder.onLoad({ filter: /.*/, namespace: "env" }, () => ({
          contents: "export const env = globalThis.__chapterTestEnv;"
        }));
      },
    }],
  });
  const route = { exports: {} };
  new Function("module", "exports", "require", routeBundle.outputFiles[0].text)(
    route, route.exports, createRequire(import.meta.url),
  );
  const current = { ...row, second_chapter: JSON.stringify({
    studentCode: "K01", studentName: "学生", studentBooth: "01", title: "物語", sections: ["小説の本文"]
  }) };
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      const prompt = JSON.parse(init.body).contents[0].parts[0].text;
      assert.match(prompt, /自転車で友達と帰った/u);
      assert.match(prompt, /選ばれた学生のプロフィール: 原動力: 探究/u);
      assert.doesNotMatch(prompt, /小説の本文/u);
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        lines: ["自転車を押して", "友達と帰った", "同じ道をゆく"]
      }) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/students") return Response.json([{ data: profiles[0] }]);
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const params = { params: Promise.resolve({ code }) };
  const malformed = await route.exports.POST(new Request("https://app.invalid", { method: "POST", body: "{" }), params);
  assert.equal(malformed.status, 400);
  const result = await route.exports.POST(new Request("https://app.invalid", {
    method: "POST", body: JSON.stringify({ memory: "自転車で友達と帰った" })
  }), params);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).chapter.poem.status, "ready");
});

test("poem failure preserves the novel and permits an explicit retry", async (t) => {
  const original = {
    studentCode: "K01", studentName: "学生", studentBooth: "01", studentSelections: profiles[0].selections,
    title: "物語", sections: ["小さな約束を交わした。", "二人は椅子を並べた。"]
  };
  const current = { ...row, second_chapter: JSON.stringify(original) };
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  t.mock.method(console, "error", () => {});
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      calls++;
      if (calls === 1) return new Response(null, { status: 429 });
      assert.match(JSON.parse(init.body).contents[0].parts[0].text, /二人は椅子を並べた/u);
      assert.match(JSON.parse(init.body).contents[0].parts[0].text, /選ばれた学生のプロフィール: 原動力: 探究/u);
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        lines: ["小さな約束を手のひらに", "今日の続きを歩いてゆく", "明日の椅子をひとつ置こう"]
      }) }] } }] });
    }
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const failure = await generateSecondChapterPoem(code);
  assert.equal(failure.status, 503);
  assert.equal(JSON.parse(current.second_chapter).poem.status, "failed");
  assert.deepEqual(JSON.parse(current.second_chapter).sections, original.sections);
  const retry = await (await generateSecondChapterPoem(code)).json();
  assert.equal(retry.chapter.poem.status, "ready");
  assert.equal(calls, 2);
});

test("a failed Gemini opening releases its reservation without saving an invented start", async (t) => {
  const current = { ...row };
  let geminiCalls = 0;
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      geminiCalls++;
      return new Response(null, { status: 502 });
    }
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const response = await createSecondChapter(new Request("https://app.invalid", {
    method: "POST", body: JSON.stringify({ stage: "opening", food: "カレーライス" })
  }), code);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /導入を生成できません/u);
  assert.equal(geminiCalls, 3);
  assert.equal(current.second_chapter, null);
});

test("missing chapter migration returns a useful error before reading or writing a chapter", async (t) => {
  const oldRow = { ...row };
  delete oldRow.second_chapter;
  t.mock.method(globalThis, "fetch", async () => Response.json([oldRow]));
  t.mock.method(console, "error", () => {});
  const read = await readSecondChapter(new Request("https://app.invalid"), code);
  assert.equal(read.status, 503);
  assert.match((await read.json()).error, /マイグレーション/u);
  const create = await createSecondChapter(new Request("https://app.invalid", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ studentCode: "K01" })
  }), code);
  assert.equal(create.status, 503);
  assert.match((await create.json()).error, /マイグレーション/u);
});

test("demo recommendations and creation require explicit opt-in and retain the temporary marker", async (t) => {
  const current = { ...row, second_chapter: null };
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(geminiResponse) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/students") return Response.json([]);
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const withoutDemo = await readSecondChapter(new Request("https://app.invalid/?recommend=1"), code);
  assert.equal(withoutDemo.status, 409);
  const recommendation = await readSecondChapter(new Request("https://app.invalid/?recommend=1&demo=1"), code);
  const { candidates } = await recommendation.json();
  assert.equal(candidates.length, 3);
  assert.ok(candidates.every((candidate) => candidate.temporary));
  const create = (demo) => createSecondChapter(new Request("https://app.invalid", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ studentCode: candidates[0].studentCode, demo }),
  }), code);
  assert.equal((await create(false)).status, 409);
  const result = await (await create(true)).json();
  assert.equal(result.chapter.temporary, true);
  const restored = await (await readSecondChapter(new Request("https://app.invalid"), code)).json();
  assert.equal(restored.chapter.temporary, true);
});

test("Gemini failures release the reservation without saving a template", async (t) => {
  const current = { ...row };
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") return new Response(null, { status: 429 });
    if (parsed.pathname === "/rest/v1/students") return Response.json(profiles.map((data) => ({ data })));
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const request = new Request("https://app.invalid", { method: "POST",
    body: JSON.stringify({ studentCode: "K01" }) });
  const response = await createSecondChapter(request, code);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /利用上限/u);
  assert.equal(current.second_chapter, null);
  assert.equal(current.final_story, row.final_story);
});

test("Gemini server failures release the reservation without saving an unrelated ending", async (t) => {
  const current = { ...row };
  let geminiCalls = 0;
  const opening = [
    "主人公は、食堂を閉める前にカレーライスの味が変わったことに気づいた。",
    "作り直しても記憶の味にならず、店を継ぐか迷う主人公の手が止まった。返事の期限も迫っていた。"
  ];
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      geminiCalls++;
      if (geminiCalls <= 3) return new Response(null, { status: 502 });
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        title: "カレーの記憶",
        sections: {
          ki: opening[0], sho: opening[1],
          ten: geminiResponse.sections.ten, ketsu: geminiResponse.sections.ketsu
        }
      }) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/students") return Response.json(profiles.map((data) => ({ data })));
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const request = () => new Request("https://app.invalid", {
    method: "POST", body: JSON.stringify({
      stage: "complete", studentCode: "K01", food: "カレーライス",
      opening: { title: "カレーの記憶", sections: opening }
    })
  });
  const response = await createSecondChapter(request(), code);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /もう一度お試しください/u);
  assert.equal(geminiCalls, 3);
  assert.equal(current.second_chapter, null);
  const retry = await createSecondChapter(request(), code);
  assert.equal(retry.status, 200);
  assert.deepEqual((await retry.json()).chapter.sections.slice(0, 2), opening);
  assert.equal(geminiCalls, 4);
});

test("Gemini failure logs identify known model settings without exposing other values", async (t) => {
  const current = { ...row };
  const env = globalThis.__chapterTestEnv;
  env.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete env.GEMINI_API_KEY; delete env.GEMINI_MODEL; });
  const errorLog = t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") return new Response(null, { status: 404 });
    if (parsed.pathname === "/rest/v1/students") return Response.json(profiles.map((data) => ({ data })));
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  for (const [setting, expected] of [
    [undefined, "default"], ["gemini-2.5-flash", "gemini-2.5-flash"],
    ["gemini-3.1-flash-lite", "gemini-3.1-flash-lite"], ["sensitive-test-value", "other"]
  ]) {
    if (setting === undefined) delete env.GEMINI_MODEL;
    else env.GEMINI_MODEL = setting;
    const response = await createSecondChapter(new Request("https://app.invalid", {
      method: "POST", body: JSON.stringify({ studentCode: "K01" })
    }), code);
    assert.equal(response.status, 502);
    assert.deepEqual(errorLog.mock.calls.at(-1).arguments, [
      "second_chapter_gemini_failed", { status: 404, model: expected }
    ]);
  }
});

test("concurrent chapter creation makes only one Gemini request", async (t) => {
  const current = { ...row };
  globalThis.__chapterTestEnv.GEMINI_API_KEY = "test-only-key";
  t.after(() => { delete globalThis.__chapterTestEnv.GEMINI_API_KEY; });
  let release;
  let started;
  const inFlight = new Promise((resolve) => { release = resolve; });
  const called = new Promise((resolve) => { started = resolve; });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      calls++;
      started();
      await inFlight;
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(geminiResponse) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/students") return Response.json(profiles.map((data) => ({ data })));
    if (init.method === "PATCH") {
      if (parsed.searchParams.get("revision") !== `eq.${current.revision}`) return Response.json([]);
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const request = () => new Request("https://app.invalid", { method: "POST",
    body: JSON.stringify({ studentCode: "K01" }) });
  const first = createSecondChapter(request(), code);
  await called;
  assert.equal((await createSecondChapter(request(), code)).status, 409);
  assert.equal((await readSecondChapter(new Request("https://app.invalid"), code)).status, 409);
  release();
  assert.equal((await first).status, 200);
  assert.equal(calls, 1);
});

test("staff can replace temporary PDF answers with actual student answers", async (t) => {
  const adminBundle = await build({
    entryPoints: [new URL("../lib/student-admin.ts", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", write: false,
    plugins: [{
      name: "test-environment",
      setup(builder) {
        builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "env", namespace: "env" }));
        builder.onLoad({ filter: /.*/, namespace: "env" }, () => ({
          contents: "export const env = globalThis.__chapterTestEnv;"
        }));
      },
    }],
  });
  const admin = { exports: {} };
  new Function("module", "exports", "require", adminBundle.outputFiles[0].text)(
    admin, admin.exports, createRequire(import.meta.url),
  );
  const password = "test-staff-password";
  globalThis.__chapterTestEnv.STUDENT_ADMIN_PASSWORD = password;
  t.after(() => { delete globalThis.__chapterTestEnv.STUDENT_ADMIN_PASSWORD; });
  const current = temporaryStudent(students[3]);
  let saved;
  t.mock.method(globalThis, "fetch", async (_url, init = {}) => {
    if (init.method === "PATCH") {
      saved = JSON.parse(init.body).data;
      return Response.json([{ data: saved }]);
    }
    return Response.json([{ data: current }]);
  });
  const request = (selections) => new Request("https://app.invalid", {
    method: "PATCH", headers: { "X-Student-Admin-Password": password, "Content-Type": "application/json" },
    body: JSON.stringify({ selections }),
  });
  assert.equal((await admin.exports.updateStudentSelections(request({ ...demoStudents[0].selections, action: "observe" }), current.code)).status, 400);
  const response = await admin.exports.updateStudentSelections(request(profiles[0].selections), current.code);
  assert.equal(response.status, 200);
  assert.deepEqual(saved.selections, profiles[0].selections);
  assert.equal(saved.selectionsTemporary, false);
  assert.equal(saved.source, undefined);
});

test("empty or non-JSON server errors are shown without a JSON parser exception", async (t) => {
  const uiBundle = await build({
    entryPoints: [new URL("../app/second-chapter.tsx", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  });
  const ui = { exports: {} };
  new Function("module", "exports", "require", uiBundle.outputFiles[0].text)(
    ui, ui.exports, createRequire(import.meta.url),
  );
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 500 }));
  await assert.rejects(ui.exports.chapterRequest("/api/test"), /HTTP 500/u);
});

test("receipt renders the cover, title and four story sections in reading order", async () => {
  const uiBundle = await build({
    entryPoints: [new URL("../app/second-chapter.tsx", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  });
  const ui = { exports: {} };
  const require = createRequire(import.meta.url);
  new Function("module", "exports", "require", uiBundle.outputFiles[0].text)(ui, ui.exports, require);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const html = renderToStaticMarkup(React.createElement(ui.exports.Receipt, {
    chapter: { title: "窓辺の手紙", sections: Object.values(geminiResponse.sections), imageUrl: "/cover",
      studentName: "三浦 灯", studentBooth: "42" }
  }));
  const content = html.slice(html.indexOf("<article"));
  const positions = ["<img", "窓辺の手紙", ...Object.values(geminiResponse.sections), "三浦 灯", "42"].map((part) => content.indexOf(part));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  const missingBooth = renderToStaticMarkup(React.createElement(ui.exports.Receipt, {
    chapter: { title: "窓辺の手紙", sections: ["本文"], studentName: "三浦 灯", studentBooth: null }
  }));
  assert.match(missingBooth, /ブース番号はスタッフにお尋ねください/u);
  const poem = renderToStaticMarkup(React.createElement(ui.exports.PoemReceipt, {
    text: "帰り道を歩く\n声が重なる\n同じ速さで"
  }));
  assert.match(poem, /思い出の詩/u);
  assert.match(poem, /帰り道を歩く\n声が重なる\n同じ速さで/u);
  assert.doesNotMatch(poem, /<img|小説の表紙画像/u);
});

test("gallery receipt prints the cover, title, author and story without a cover page", async () => {
  const uiBundle = await build({
    entryPoints: [new URL("../app/bookshelf.tsx", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  });
  const ui = { exports: {} };
  const require = createRequire(import.meta.url);
  new Function("module", "exports", "require", uiBundle.outputFiles[0].text)(ui, ui.exports, require);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const props = {
    book: { author: "作者", coverUrl: "/fallback" },
    edition: { imageUrl: "/cover", story: { title: "窓辺の手紙", body: "第一段落。\n\n第二段落。" } }
  };
  const html = renderToStaticMarkup(React.createElement(ui.exports.BookReceipt, props));
  const content = html.slice(html.indexOf("<article"));
  const positions = ["<img", "窓辺の手紙</h3>", "作者", "第一段落。", "第二段落。"].map((part) => content.indexOf(part));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.match(content, /src="\/cover"/u);
  assert.doesNotMatch(content, /book-print-cover/u);
  const fallback = renderToStaticMarkup(React.createElement(ui.exports.BookReceipt, {
    ...props, edition: { ...props.edition, imageUrl: null }
  }));
  assert.match(fallback, /src="\/fallback"/u);
});

test("kinetic scenes preserve every character in order and mark the story's turn", async () => {
  const uiBundle = await build({
    entryPoints: [new URL("../app/second-chapter.tsx", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  });
  const ui = { exports: {} };
  new Function("module", "exports", "require", uiBundle.outputFiles[0].text)(
    ui, ui.exports, createRequire(import.meta.url),
  );
  const sections = ["あ".repeat(31) + "🌸" + "い".repeat(35), "承。", "転".repeat(40), "結。"];
  const scenes = ui.exports.chapterMotionScenes(sections);
  assert.equal(scenes.map(({ text }) => text).join(""), sections.join(""));
  assert.ok(scenes.every(({ text }) => Array.from(text).length <= 32));
  assert.equal(scenes.filter(({ turn }) => turn).map(({ text }) => text).join(""), sections[2]);
  assert.equal(scenes.filter(({ turn, sectionStart }) => turn && sectionStart).length, 1);
});

test("cover generation fails explicitly without provider configuration", async () => {
  assert.equal((await generateSecondChapterImage(code)).status, 503);
});

test("cover generation stores the generated image once, separate from the original novel", async (t) => {
  const env = globalThis.__chapterTestEnv;
  env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  env.CLOUDFLARE_API_TOKEN = "test-only-token";
  t.after(() => { delete env.CLOUDFLARE_ACCOUNT_ID; delete env.CLOUDFLARE_API_TOKEN; });
  const candidate = secondChapterCandidates(demoStudents[0].selections, profiles)[0];
  const current = { ...row, second_chapter: JSON.stringify({
    genreId: null, studentCode: candidate.studentCode, studentName: candidate.studentName, ...candidate.story,
  }) };
  let generated = 0;
  let uploaded = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "api.cloudflare.com") {
      generated++;
      const prompt = JSON.parse(init.body).prompt;
      assert.ok(!prompt.includes(current.visitor_name));
      assert.ok(!prompt.includes(candidate.studentName));
      return Response.json({ result: { image: "/9j/" } });
    }
    if (parsed.pathname.startsWith("/storage/v1/object/novel-images/")) {
      uploaded++;
      return new Response(null, { status: 200 });
    }
    if (parsed.pathname.startsWith("/storage/v1/object/authenticated/novel-images/")) {
      return new Response(Uint8Array.from([255, 216, 255]), { headers: { "Content-Type": "image/jpeg" } });
    }
    if (parsed.pathname === "/rest/v1/students") {
      return Response.json(profiles.filter((student) => parsed.searchParams.get("code") === `eq.${student.code}`).map((data) => ({ data })));
    }
    assert.equal(parsed.pathname, "/rest/v1/visits");
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const response = await generateSecondChapterImage(code);
  assert.equal(response.status, 200);
  const { chapter } = await response.json();
  assert.equal(chapter.imageStatus, "ready");
  assert.equal(chapter.studentBooth, candidate.studentBooth);
  assert.equal(current.final_story, row.final_story);
  assert.equal((await readSecondChapterImage(new Request("https://app.invalid/image"), code)).status, 200);
  assert.equal((await generateSecondChapterImage(code)).status, 200);
  assert.equal(generated, 1);
  assert.equal(uploaded, 1);
});
