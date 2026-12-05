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
profiles[1].selections.quality = "ideas";
profiles[2].selections.action = "analytical";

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
    assert.ok(candidate.reason && candidate.profileIntroduction);
    assert.match(candidate.profileIntroduction, /原動力に/u);
    assert.match(candidate.profileIntroduction, /持ち味として生かす学生です/u);
    assert.equal(Object.hasOwn(candidate, "story"), false);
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

test("all visitor action choices and student qualities can be recommended", () => {
  for (const [action] of categories.find((category) => category.id === "action").choices) {
    for (const [quality] of studentCategories.find((category) => category.id === "quality").choices) {
      const student = { ...profiles[0], selections: { ...profiles[0].selections, quality } };
      const result = secondChapterCandidates({ ...demoStudents[0].selections, action }, [student]);
      assert.equal(result.length, 1);
      assert.ok(result[0].reason);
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

test("every student PDF option can be recommended", () => {
  for (const { id, choices } of studentCategories) {
    for (const [value] of choices) {
      const student = { ...profiles[0], selections: { ...profiles[0].selections, [id]: value } };
      const [candidate] = secondChapterCandidates(demoStudents[0].selections, [student]);
      assert.ok(candidate);
      assert.doesNotMatch(`${candidate.reason}${candidate.profileIntroduction}`, /undefined/u);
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

globalThis.__chapterTestEnv = { SUPABASE_URL: "https://example.supabase.invalid", SUPABASE_SECRET_KEY: "test-only" };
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
  let saved, savedPhrase, savedFlower;
  t.mock.method(globalThis, "fetch", async (_url, init = {}) => {
    if (init.method === "PATCH") {
      const body = JSON.parse(init.body);
      saved = body.data;
      savedPhrase = body.hanakotaba;
      savedFlower = body.flowers;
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
  assert.equal(savedPhrase, null);
  assert.equal(savedFlower, null);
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

test("student recommendation card shows the name and saved flower phrase", async () => {
  const uiBundle = await build({
    entryPoints: [new URL("../app/second-chapter.tsx", import.meta.url).pathname],
    bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  });
  const ui = { exports: {} };
  const require = createRequire(import.meta.url);
  new Function("module", "exports", "require", uiBundle.outputFiles[0].text)(ui, ui.exports, require);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const item = { studentCode: "K42", studentName: "学生42", selections: profiles[0].selections,
    temporary: true, profileIntroduction: "以前の説明", hanakotaba: "心の奥にそっと耳を澄ます", flowers: "スミレ" };
  const render = (candidate) => renderToStaticMarkup(React.createElement(ui.exports.StudentCandidate,
    { item: candidate, selected: false, onSelect: () => {} }));
  const html = render(item);
  assert.match(html, /学生42/u);
  assert.match(html, /心の奥にそっと耳を澄ます/u);
  assert.match(html, /花：スミレ/u);
  assert.match(html, /仮のプロフィール/u);
  assert.doesNotMatch(html, /以前の説明/u);
  assert.match(render({ ...item, hanakotaba: null }), /花言葉は準備中です/u);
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
