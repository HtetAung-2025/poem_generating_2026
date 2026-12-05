import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { build } from "esbuild";
import { demoStudents, students } from "../lib/story-data.mjs";
import { temporaryStudent } from "../lib/second-chapter.mjs";

const bundle = await build({
  entryPoints: [new URL("../lib/visits-server.ts", import.meta.url).pathname],
  bundle: true, platform: "node", format: "cjs", write: false,
  plugins: [{
    name: "test-environment",
    setup(builder) {
      builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "env", namespace: "env" }));
      builder.onLoad({ filter: /.*/, namespace: "env" }, () => ({ contents: "export const env = globalThis.__poemEnv;" }));
    }
  }]
});
globalThis.__poemEnv = { SUPABASE_URL: "https://example.supabase.invalid", SUPABASE_SECRET_KEY: "test-only", GEMINI_API_KEY: "test-only" };
const compiled = { exports: {} };
new Function("module", "exports", "require", bundle.outputFiles[0].text)(compiled, compiled.exports, createRequire(import.meta.url));
const { createVisit, readVisit, readPoemExperience, createPoemExperience, retiredNovel, changeVisit, readPoemGallery, readBoothVisitor } = compiled.exports;
const code = "AB23456789";
const row = {
  id: "11111111-1111-4111-8111-111111111111", code, visitor_name: "遥", selections: JSON.stringify(demoStudents[0].selections),
  revision: 1, poem_work: null, legacy_poem: null, hanakotaba: "風を受けて歩いてゆく", flowers: "バラ"
};
function studentRows(parsed) {
  const codeFilter = parsed.searchParams.get("code");
  if (!codeFilter) return [];
  const student = students.find((item) => `eq.${item.code}` === codeFilter);
  return student ? [{ code: student.code, data: temporaryStudent(student), hanakotaba: "光を見つけて笑い合う", flowers: "スミレ" }] : [];
}
const post = (body) => new Request("https://app.invalid", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
});

test("retired novel actions cannot modify visits", async (t) => {
  let writes = 0;
  t.mock.method(globalThis, "fetch", async (_url, init = {}) => {
    if (init.method) writes++;
    return Response.json([row]);
  });
  for (const action of ["start", "encounter", "finish"]) {
    assert.equal((await changeVisit(post({ action, studentCode: "K01" }))).status, 410);
  }
  assert.equal(retiredNovel().status, 410);
  assert.equal(writes, 0);
});

test("poem-only migration preserves both poems and removes novel and video columns", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of ["0000_visits.sql", "0001_booth_books.sql", "0002_second_chapter.sql", "0003_poem_work.sql"]) {
      db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    }
    const poem = { status: "ready", title: "以前", text: "以前の詩", completedAt: 12 };
    const direct = JSON.stringify({ status: "ready", text: "新しい詩" });
    db.prepare(`INSERT INTO visits (id, code, creation_key, selections, genre, original, encounters, current, final_story, second_chapter, poem_work)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run("id", code, "key", "{}", "", "null", "[]", "null",
      '{"title":"小説"}', JSON.stringify({ studentName: "学生", sections: ["小説"], poem }), direct);
    db.exec(readFileSync(new URL("../drizzle/0004_poem_only.sql", import.meta.url), "utf8"));
    const saved = db.prepare("SELECT poem_work, legacy_poem FROM visits").get();
    assert.equal(saved.poem_work, direct);
    assert.deepEqual(JSON.parse(saved.legacy_poem), { studentName: "学生", poem });
    const columns = db.prepare("PRAGMA table_info(visits)").all().map(({ name }) => name);
    assert.ok(!columns.includes("second_chapter"));
    assert.ok(!columns.includes("video_key"));
  } finally { db.close(); }
});

test("poem-only migration rejects malformed legacy data without dropping columns", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of ["0000_visits.sql", "0001_booth_books.sql", "0002_second_chapter.sql", "0003_poem_work.sql"]) {
      db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    }
    db.prepare(`INSERT INTO visits (id, code, creation_key, selections, genre, original, encounters, current, second_chapter)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run("id", code, "key", "{}", "", "null", "[]", "null", "{broken");
    db.exec("BEGIN");
    assert.throws(() => db.exec(readFileSync(new URL("../drizzle/0004_poem_only.sql", import.meta.url), "utf8")));
    db.exec("ROLLBACK");
    assert.equal(db.prepare("SELECT second_chapter FROM visits").get().second_chapter, "{broken");
  } finally { db.close(); }
});

test("new and recovered visitor IDs work with separate local tables", async (t) => {
  const db = new DatabaseSync(":memory:");
  for (const file of ["0000_visits.sql", "0001_booth_books.sql", "0002_second_chapter.sql", "0003_poem_work.sql", "0004_poem_only.sql", "0005_separate_poems.sql", "0006_rename_id_and_poems.sql", "0007_hanakotaba.sql", "0008_flowers.sql"]) {
    db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  const env = globalThis.__poemEnv;
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = env;
  delete env.SUPABASE_URL;
  delete env.SUPABASE_SECRET_KEY;
  env.DB = { prepare: (sql) => ({
    bind: (...args) => ({
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
      first: async () => db.prepare(sql).get(...args) ?? null
    })
  }) };
  t.after(() => {
    env.SUPABASE_URL = SUPABASE_URL;
    env.SUPABASE_SECRET_KEY = SUPABASE_SECRET_KEY;
    delete env.DB;
    db.close();
  });
  const input = { selections: demoStudents[0].selections, requestKey: "11111111-1111-4111-8111-111111111111", name: "遥" };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 429 });
    const result = calls === 2 ? { hanakotaba: "風を受けて歩いてゆく" } : { flower: "バラ" };
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] });
  });
  assert.equal((await createVisit(post(input))).status, 503);
  const first = await (await createVisit(post(input))).json();
  const second = await (await createVisit(post(input))).json();
  assert.equal(first.visit.code, second.visit.code);
  assert.equal(first.visit.hanakotaba, "風を受けて歩いてゆく");
  assert.equal(first.visit.flowers, "バラ");
  assert.equal(calls, 3);
  assert.equal(db.prepare('SELECT count(*) AS count FROM "ID"').get().count, 1);
  assert.equal((await (await readVisit(first.visit.code)).json()).visit.name, "遥");
  for (const student of students) {
    db.prepare("INSERT INTO students (code, data, hanakotaba, flowers) VALUES (?, ?, ?, ?)")
      .run(student.code, JSON.stringify(temporaryStudent(student)), "光を見つけて笑い合う", "スミレ");
  }
  const recommended = await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), first.visit.code)).json();
  assert.equal(recommended.candidates.length, 3);
  assert.ok(recommended.candidates.every((candidate) => candidate.hanakotaba === "光を見つけて笑い合う"));
  assert.ok(recommended.candidates.every((candidate) => candidate.flowers === "スミレ"));
  const selectedCode = recommended.candidates[0].studentCode;
  db.prepare("UPDATE students SET flowers = NULL WHERE code = ?").run(selectedCode);
  const regenerated = await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), first.visit.code)).json();
  assert.equal(regenerated.candidates.find((candidate) => candidate.studentCode === selectedCode).flowers, "バラ");
  assert.equal(db.prepare("SELECT flowers FROM students WHERE code = ?").get(selectedCode).flowers, "バラ");
  await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), first.visit.code);
  assert.equal(calls, 4);
});

test("recommendations expose saved phrases only for matching student profiles", async (t) => {
  let phraseReads = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === "/rest/v1/ID" || parsed.pathname === "/rest/v1/generated-poems") return Response.json([row]);
    if (parsed.pathname === "/rest/v1/students") {
      if (!parsed.searchParams.has("code")) return Response.json([]);
      const [student] = studentRows(parsed);
      phraseReads++;
      if (phraseReads === 2) student.hanakotaba = null;
      return Response.json([student]);
    }
    throw new Error(`Unexpected request: ${parsed.pathname}`);
  });
  const response = await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), code);
  assert.equal(response.status, 200);
  const { candidates } = await response.json();
  assert.equal(candidates.length, 3);
  assert.deepEqual(candidates.map((candidate) => candidate.hanakotaba), ["光を見つけて笑い合う", null, "光を見つけて笑い合う"]);
  assert.ok(candidates.every((candidate) => candidate.flowers === "スミレ"));
});

test("Supabase creates visitor IDs in the renamed table", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, "/rest/v1/ID");
    assert.equal(init.method, "POST");
    assert.equal(parsed.searchParams.get("on_conflict"), "creation_key");
    return Response.json([{ ...row, ...JSON.parse(init.body) }], { status: 201 });
  });
  const response = await createVisit(post({
    selections: demoStudents[0].selections,
    requestKey: "11111111-1111-4111-8111-111111111111",
    name: "遥"
  }));
  assert.equal(response.status, 201);
  assert.equal((await response.json()).visit.name, "遥");
});

test("direct poem generation reserves once, survives concurrent updates, and restores the poem", async (t) => {
  const current = { ...row };
  let release, started;
  const waiting = new Promise((resolve) => { release = resolve; });
  const called = new Promise((resolve) => { started = resolve; });
  let calls = 0, prompt = "";
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      calls++;
      prompt = JSON.parse(init.body).contents[0].parts[0].text;
      started();
      await waiting;
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title: "帰り道", lines: ["小さな約束", "帰り道の笑い声", "明日へ歩いてゆく"] }) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/students") return Response.json(studentRows(parsed));
    if (parsed.pathname === "/rest/v1/ID") return Response.json([current]);
    assert.equal(parsed.pathname, "/rest/v1/generated-poems");
    if (init.method === "PATCH") {
      if (parsed.searchParams.get("revision") !== `eq.${current.revision}`) return Response.json([]);
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });
  const recommendations = await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), code)).json();
  assert.equal(recommendations.candidates.length, 3);
  const input = { studentCode: recommendations.candidates[0].studentCode, demo: true, memory: "友達と帰った日" };
  const first = createPoemExperience(post(input), code);
  await called;
  assert.equal((await (await createPoemExperience(post(input), code)).json()).poem.status, "generating");
  current.revision++;
  release();
  const result = await (await first).json();
  assert.equal(result.poem.status, "ready");
  assert.equal(result.poem.title, "帰り道");
  assert.equal(calls, 1);
  assert.match(prompt, /友達と帰った日/u);
  assert.match(prompt, /来場者の花言葉: 風を受けて歩いてゆく/u);
  assert.match(prompt, /学生の花言葉: 光を見つけて笑い合う/u);
  assert.ok(!prompt.includes(code));
  assert.ok(!prompt.includes(row.visitor_name));
  assert.equal(current.legacy_poem, row.legacy_poem);
  assert.ok(!current.poem_work.includes(input.memory));
  const restored = await (await readPoemExperience(new Request("https://app.invalid"), code)).json();
  assert.equal(restored.poem.text, result.poem.text);
  await createPoemExperience(post(input), code);
  assert.equal(calls, 1);
});

test("concurrent first poem reservations for a new ID generate only once", async (t) => {
  const db = new DatabaseSync(":memory:");
  for (const file of ["0000_visits.sql", "0001_booth_books.sql", "0002_second_chapter.sql", "0003_poem_work.sql", "0004_poem_only.sql", "0005_separate_poems.sql", "0006_rename_id_and_poems.sql", "0007_hanakotaba.sql", "0008_flowers.sql"]) {
    db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  db.prepare('INSERT INTO "ID" (id, code, creation_key, selections, visitor_name, hanakotaba) VALUES (?, ?, ?, ?, ?, ?)')
    .run(row.id, code, "key", row.selections, row.visitor_name, row.hanakotaba);
  const env = globalThis.__poemEnv;
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = env;
  delete env.SUPABASE_URL;
  delete env.SUPABASE_SECRET_KEY;
  env.DB = { prepare: (sql) => ({ bind: (...args) => ({
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    first: async () => db.prepare(sql).get(...args) ?? null
  }) }) };
  t.after(() => {
    env.SUPABASE_URL = SUPABASE_URL; env.SUPABASE_SECRET_KEY = SUPABASE_SECRET_KEY;
    delete env.DB; db.close();
  });
  let release, started, calls = 0;
  const waiting = new Promise((resolve) => { release = resolve; });
  const called = new Promise((resolve) => { started = resolve; });
  for (const student of students) {
    db.prepare("INSERT INTO students (code, data, flowers) VALUES (?, ?, ?)")
      .run(student.code, JSON.stringify(temporaryStudent(student)), "スミレ");
  }
  t.mock.method(globalThis, "fetch", async () => {
    calls++; started(); await waiting;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
      title: "光", lines: ["声を重ねて", "一歩を踏み出す", "その先へ"]
    }) }] } }] });
  });
  const candidates = (await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), code)).json()).candidates;
  const input = { studentCode: candidates[0].studentCode, demo: true };
  const selected = students.find((item) => item.code === input.studentCode);
  db.prepare("UPDATE students SET hanakotaba = ? WHERE code = ?")
    .run("光を見つけて笑い合う", selected.code);
  const first = createPoemExperience(post(input), code);
  await called;
  const second = await createPoemExperience(post(input), code);
  assert.equal((await second.json()).poem.status, "generating");
  release();
  assert.equal((await (await first).json()).poem.status, "ready");
  assert.equal(calls, 1);
  assert.equal(db.prepare('SELECT count(*) AS count FROM "generated-poems"').get().count, 1);
});

test("existing visitor and student phrases are generated once and used with the memory", async (t) => {
  const db = new DatabaseSync(":memory:");
  for (const file of ["0000_visits.sql", "0001_booth_books.sql", "0002_second_chapter.sql", "0003_poem_work.sql", "0004_poem_only.sql", "0005_separate_poems.sql", "0006_rename_id_and_poems.sql", "0007_hanakotaba.sql", "0008_flowers.sql"]) {
    db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  db.prepare('INSERT INTO "ID" (id, code, creation_key, selections, visitor_name) VALUES (?, ?, ?, ?, ?)')
    .run(row.id, code, "key", row.selections, row.visitor_name);
  const env = globalThis.__poemEnv;
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = env;
  delete env.SUPABASE_URL; delete env.SUPABASE_SECRET_KEY;
  env.DB = { prepare: (sql) => ({ bind: (...args) => ({
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    first: async () => db.prepare(sql).get(...args) ?? null
  }) }) };
  t.after(() => {
    env.SUPABASE_URL = SUPABASE_URL; env.SUPABASE_SECRET_KEY = SUPABASE_SECRET_KEY;
    delete env.DB; db.close();
  });
  for (const student of students) {
    db.prepare("INSERT INTO students (code, data, flowers) VALUES (?, ?, ?)")
      .run(student.code, JSON.stringify(temporaryStudent(student)), "スミレ");
  }
  let phrases = 0, poems = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const body = JSON.parse(init.body);
    let result;
    if (body.generationConfig.responseSchema.properties.hanakotaba) {
      result = { hanakotaba: phrases++ === 0 ? "風を受けて歩いてゆく" : "光を見つけて笑い合う" };
    } else {
      poems++;
      const prompt = body.contents[0].parts[0].text;
      assert.match(prompt, /来場者の花言葉: 風を受けて歩いてゆく/u);
      assert.match(prompt, /学生の花言葉: 光を見つけて笑い合う/u);
      assert.match(prompt, /文化祭で友達と笑った/u);
      assert.doesNotMatch(prompt, /遥|Visitor choices|学生のプロフィール/u);
      result = { title: "光", lines: ["声を重ねて", "一歩を踏み出す", "その先へ"] };
    }
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] });
  });
  const candidates = (await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), code)).json()).candidates;
  const input = { studentCode: candidates[0].studentCode, demo: true, memory: "文化祭で友達と笑った" };
  const response = await createPoemExperience(post(input), code);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).poem.status, "ready");
  assert.equal(db.prepare('SELECT hanakotaba FROM "ID" WHERE id = ?').get(row.id).hanakotaba, "風を受けて歩いてゆく");
  assert.equal(db.prepare("SELECT hanakotaba FROM students WHERE code = ?").get(input.studentCode).hanakotaba, "光を見つけて笑い合う");
  await createPoemExperience(post(input), code);
  assert.equal(phrases, 2);
  assert.equal(poems, 1);
});

test("Supabase reserves a first poem in the new table and restores it", async (t) => {
  let saved = null, calls = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      calls++;
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        title: "光", lines: ["声を重ねて", "一歩を踏み出す", "その先へ"]
      }) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/ID") return Response.json([row]);
    if (parsed.pathname === "/rest/v1/students") return Response.json(studentRows(parsed));
    assert.equal(parsed.pathname, "/rest/v1/generated-poems");
    if (init.method === "POST") {
      assert.equal(parsed.searchParams.get("on_conflict"), "visit_id");
      if (saved) return Response.json([]);
      saved = JSON.parse(init.body);
      return Response.json([saved], { status: 201 });
    }
    if (init.method === "PATCH") {
      if (parsed.searchParams.get("revision") !== `eq.${saved.revision}`) return Response.json([]);
      Object.assign(saved, JSON.parse(init.body));
      return Response.json([{ visit_id: row.id }]);
    }
    return Response.json(saved ? [saved] : []);
  });
  const candidates = (await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), code)).json()).candidates;
  const input = { studentCode: candidates[0].studentCode, demo: true };
  assert.equal((await (await createPoemExperience(post(input), code)).json()).poem.status, "ready");
  assert.equal((await (await readPoemExperience(new Request("https://app.invalid"), code)).json()).poem.title, "光");
  await createPoemExperience(post(input), code);
  assert.equal(calls, 1);
});

test("Supabase saves missing visitor and student phrases before generating a poem", async (t) => {
  const visitor = { ...row, hanakotaba: null };
  let student = null, work = null, phraseCalls = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      const body = JSON.parse(init.body);
      const phraseRequest = body.generationConfig.responseSchema.properties.hanakotaba;
      const result = phraseRequest
        ? { hanakotaba: phraseCalls++ === 0 ? "風を受けて歩いてゆく" : "光を見つけて笑い合う" }
        : { title: "光", lines: ["声を重ねて", "一歩を踏み出す", "その先へ"] };
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/ID") {
      if (init.method === "PATCH") {
        assert.equal(parsed.searchParams.get("hanakotaba"), "is.null");
        visitor.hanakotaba = JSON.parse(init.body).hanakotaba;
        return Response.json([{ hanakotaba: visitor.hanakotaba }]);
      }
      return Response.json([visitor]);
    }
    if (parsed.pathname === "/rest/v1/students") {
      if (init.method === "POST") {
        const inserted = JSON.parse(init.body);
        student = { ...inserted, hanakotaba: null };
        return new Response(null, { status: 201 });
      }
      if (init.method === "PATCH") {
        assert.equal(parsed.searchParams.get("data"), `eq.${JSON.stringify(student.data)}`);
        assert.equal(parsed.searchParams.get("hanakotaba"), "is.null");
        student.hanakotaba = JSON.parse(init.body).hanakotaba;
        return Response.json([{ hanakotaba: student.hanakotaba }]);
      }
      if (!parsed.searchParams.has("code")) return Response.json([]);
      return Response.json(student ? [student] : studentRows(parsed));
    }
    assert.equal(parsed.pathname, "/rest/v1/generated-poems");
    if (init.method === "POST") {
      work = JSON.parse(init.body);
      return Response.json([work], { status: 201 });
    }
    if (init.method === "PATCH") {
      Object.assign(work, JSON.parse(init.body));
      return Response.json([{ visit_id: row.id }]);
    }
    return Response.json(work ? [work] : []);
  });
  const candidates = (await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), code)).json()).candidates;
  const selected = students.find((item) => item.code === candidates[0].studentCode);
  student = { code: selected.code, data: temporaryStudent(selected), hanakotaba: null, flowers: "スミレ" };
  const result = await createPoemExperience(post({ studentCode: candidates[0].studentCode, demo: true }), code);
  assert.equal(result.status, 200);
  assert.equal(visitor.hanakotaba, "風を受けて歩いてゆく");
  assert.equal(student.hanakotaba, "光を見つけて笑い合う");
  assert.equal(phraseCalls, 2);
});

test("a student answer change during phrase generation cannot save a stale phrase", async (t) => {
  let student = null, work = null, poemCalls = 0;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      const body = JSON.parse(init.body);
      if (!body.generationConfig.responseSchema.properties.hanakotaba) poemCalls++;
      student.data = { ...student.data, selections: { ...student.data.selections,
        motivation: student.data.selections.motivation === "change" ? "inquiry" : "change" } };
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ hanakotaba: "風を受けて歩いてゆく" }) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/ID") return Response.json([row]);
    if (parsed.pathname === "/rest/v1/students") {
      if (init.method === "PATCH") {
        assert.notEqual(parsed.searchParams.get("data"), `eq.${JSON.stringify(student.data)}`);
        return Response.json([]);
      }
      if (!parsed.searchParams.has("code")) return Response.json([]);
      return Response.json(student ? [student] : studentRows(parsed));
    }
    if (init.method === "POST") { work = JSON.parse(init.body); return Response.json([work]); }
    if (init.method === "PATCH") { Object.assign(work, JSON.parse(init.body)); return Response.json([{ visit_id: row.id }]); }
    return Response.json(work ? [work] : []);
  });
  const candidates = (await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), code)).json()).candidates;
  const selected = students.find((item) => item.code === candidates[0].studentCode);
  student = { code: selected.code, data: temporaryStudent(selected), hanakotaba: null, flowers: "スミレ" };
  const response = await createPoemExperience(post({ studentCode: candidates[0].studentCode, demo: true }), code);
  assert.equal(response.status, 409);
  assert.equal(student.hanakotaba, null);
  assert.equal(JSON.parse(work.poem_work).status, "failed");
  assert.equal(poemCalls, 0);
});

test("failed poems can be retried without a memory", async (t) => {
  const current = { ...row };
  let fail = true;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      if (fail) return new Response("unavailable", { status: 503 });
      const prompt = JSON.parse(init.body).contents[0].parts[0].text;
      assert.match(prompt, /二人の出会いを感じる/u);
      assert.doesNotMatch(prompt, /Current novel:/u);
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title: "その先へ", lines: ["声を重ねて", "一歩を踏み出す", "その先へ"] }) }] } }] });
    }
    if (parsed.pathname === "/rest/v1/students") return Response.json(studentRows(parsed));
    if (init.method === "PATCH") {
      Object.assign(current, JSON.parse(init.body));
      return Response.json([{ id: current.id }]);
    }
    return Response.json([current]);
  });

  const candidates = (await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), code)).json()).candidates;
  const input = { studentCode: candidates[0].studentCode, demo: true };
  assert.equal((await createPoemExperience(post({ ...input, memory: "あ".repeat(121) }), code)).status, 400);
  assert.equal((await createPoemExperience(post(input), code)).status, 503);
  assert.equal(JSON.parse(current.poem_work).status, "failed");
  fail = false;
  assert.equal((await (await createPoemExperience(post(input), code)).json()).poem.status, "ready");
  assert.equal(current.legacy_poem, row.legacy_poem);
});

test("gallery includes both completed poems and excludes private visit data and incomplete poems", async (t) => {
  const rows = [
    { ...row, poem_work: JSON.stringify({ status: "ready", title: "新しい詩", text: "新しい本文", completedAt: 20 }),
      legacy_poem: JSON.stringify({ poem: { status: "ready", text: "以前の本文", completedAt: 10 } }) },
    { ...row, id: "another", poem_work: JSON.stringify({ status: "failed", text: "未完成" }),
      legacy_poem: JSON.stringify({ poem: { status: "generating", text: "生成中" } }) }
  ];
  t.mock.method(globalThis, "fetch", async (url) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, "/rest/v1/generated-poems");
    assert.match(parsed.searchParams.get("select"), /visitor:ID!inner/);
    return Response.json(rows.map((item) => ({
      ...item, visit_id: item.id, visitor: { visitor_name: item.visitor_name }
    })));
  });
  const response = await readPoemGallery();
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual((await response.json()).poems, [
    { author: "遥", title: "新しい詩", text: "新しい本文" },
    { author: "遥", title: null, text: "以前の本文" }
  ]);
});

test("gallery reads completed poems from local D1", async (t) => {
  const db = new DatabaseSync(":memory:");
  for (const file of ["0000_visits.sql", "0001_booth_books.sql", "0002_second_chapter.sql", "0003_poem_work.sql"]) {
    db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  db.prepare(`INSERT INTO visits (id, code, creation_key, selections, genre, original, encounters, current,
    visitor_name, poem_work, second_chapter) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    row.id, code, "key", "{}", "", "null", "[]", "null", "遥",
    JSON.stringify({ status: "ready", title: "光", text: "新しい詩" }),
    JSON.stringify({ poem: { status: "ready", text: "以前の詩" } })
  );
  db.exec(readFileSync(new URL("../drizzle/0004_poem_only.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../drizzle/0005_separate_poems.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../drizzle/0006_rename_id_and_poems.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../drizzle/0007_hanakotaba.sql", import.meta.url), "utf8"));
  const saved = db.prepare('SELECT * FROM "generated-poems" WHERE visit_id = ?').get(row.id);
  assert.equal(JSON.parse(saved.poem_work).text, "新しい詩");
  assert.equal(JSON.parse(saved.legacy_poem).poem.text, "以前の詩");
  const columns = db.prepare('PRAGMA table_info("ID")').all().map(({ name }) => name);
  assert.ok(!columns.includes("poem_work") && !columns.includes("legacy_poem"));
  assert.equal(db.prepare('SELECT code FROM "ID" WHERE id = ?').get(row.id).code, code);
  assert.equal(db.prepare('PRAGMA foreign_key_list("generated-poems")').get().table, "ID");
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('visits', 'poems')").all(), []);
  const env = globalThis.__poemEnv;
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
  const poems = (await (await readPoemGallery()).json()).poems;
  assert.deepEqual(poems.map(({ text }) => text).sort(), ["以前の詩", "新しい詩"].sort());
});

test("booth visitor lookup requires its own key and returns only approved fields", async (t) => {
  const env = globalThis.__poemEnv;
  const key = "test-key-not-for-production-1234567890";
  env.BOOTH_API_KEY = key;
  t.after(() => delete env.BOOTH_API_KEY);
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return Response.json([row]); });
  const request = (credential, body = { code }) => new Request("https://app.invalid/api/booth/visitor", {
    method: "POST", headers: { "content-type": "application/json", authorization: credential },
    body: JSON.stringify(body)
  });
  assert.equal((await readBoothVisitor(request("Bearer wrong"))).status, 401);
  assert.equal(calls, 0);
  assert.equal((await readBoothVisitor(request(`Bearer ${key}`, { code: "bad" }))).status, 400);
  const response = await readBoothVisitor(request(`Bearer ${key}`));
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { visitor: { code, name: "遥", selections: demoStudents[0].selections } });
  delete env.BOOTH_API_KEY;
  assert.equal((await readBoothVisitor(request(`Bearer ${key}`))).status, 503);
});
