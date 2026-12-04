import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { build } from "esbuild";
import { demoStudents } from "../lib/story-data.mjs";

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
  revision: 1, poem_work: null, legacy_poem: null
};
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
  for (const file of ["0000_visits.sql", "0001_booth_books.sql", "0002_second_chapter.sql", "0003_poem_work.sql", "0004_poem_only.sql", "0005_separate_poems.sql", "0006_rename_id_and_poems.sql"]) {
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
  const first = await (await createVisit(post(input))).json();
  const second = await (await createVisit(post(input))).json();
  assert.equal(first.visit.code, second.visit.code);
  assert.equal((await (await readVisit(first.visit.code)).json()).visit.name, "遥");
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
    if (parsed.pathname === "/rest/v1/students") return Response.json([]);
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
  assert.match(prompt, /Visitor choices: /u);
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
  for (const file of ["0000_visits.sql", "0001_booth_books.sql", "0002_second_chapter.sql", "0003_poem_work.sql", "0004_poem_only.sql", "0005_separate_poems.sql", "0006_rename_id_and_poems.sql"]) {
    db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  db.prepare('INSERT INTO "ID" (id, code, creation_key, selections, visitor_name) VALUES (?, ?, ?, ?, ?)')
    .run(row.id, code, "key", row.selections, row.visitor_name);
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
  t.mock.method(globalThis, "fetch", async () => {
    calls++; started(); await waiting;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
      title: "光", lines: ["声を重ねて", "一歩を踏み出す", "その先へ"]
    }) }] } }] });
  });
  const candidates = (await (await readPoemExperience(new Request("https://app.invalid?recommend=1&demo=1"), code)).json()).candidates;
  const input = { studentCode: candidates[0].studentCode, demo: true };
  const first = createPoemExperience(post(input), code);
  await called;
  const second = await createPoemExperience(post(input), code);
  assert.equal((await second.json()).poem.status, "generating");
  release();
  assert.equal((await (await first).json()).poem.status, "ready");
  assert.equal(calls, 1);
  assert.equal(db.prepare('SELECT count(*) AS count FROM "generated-poems"').get().count, 1);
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
    if (parsed.pathname === "/rest/v1/students") return Response.json([]);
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
    if (parsed.pathname === "/rest/v1/students") return Response.json([]);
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
