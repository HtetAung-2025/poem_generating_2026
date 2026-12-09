import { env } from "cloudflare:workers";
import { genreBackgroundUrls } from "./genre-background.mjs";
import { GeminiStoryError, generateFlower, generateGeminiStory, generateHanakotaba } from "./gemini-story.mjs";
import { secondChapterCandidates, temporaryStudent } from "./second-chapter.mjs";
import { getSupabaseConfig } from "./supabase";
import { SupabaseRequestError, encodeStoragePath, supabaseJson } from "./supabase-rest.mjs";
import { genres, students, validSelections } from "./story-data.mjs";
import type { Student, Visit } from "./visit-types";

const CODE_ALPHABET = "ABCDEFGHJKLMNOPQRSTUVWXYZ23456789";
const CODE = /^[A-Z0-9]{1,64}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POEM_LEASE_MS = 180_000;

function recommendationRandom(seedText: string) {
  let state = 2166136261;
  for (const character of seedText) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

type ChapterPoem = {
  status: "generating" | "ready" | "failed";
  job?: string;
  started?: number;
  text?: string;
  title?: string;
  completedAt?: number;
  message?: string;
};
type PoemWork = {
  status: "generating" | "ready" | "failed";
  job: string;
  started: number;
  studentCode: string;
  studentName: string;
  studentBooth: string;
  studentSelections: Record<string, string>;
  temporary: boolean;
  text?: string;
  title?: string;
  completedAt?: number;
  message?: string;
};

type VisitRow = {
  id: string;
  code: string;
  selections: string;
  revision: number;
  visitor_name: string;
  hanakotaba: string | null;
  flowers: string | null;
  poem_work: string | null;
  legacy_poem: string | null;
  poem_exists: boolean;
};
type PoemRow = { visit_id: string; revision: number; poem_work: string | null; legacy_poem: string | null };
function parseJson<T>(value: T | string): T {
  return typeof value === "string" ? (JSON.parse(value) as T) : value;
}
function db() {
  if (!env.DB) throw new Error("The visit database is unavailable.");
  return env.DB;
}

function supabase() {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Supabase is not configured.");
  return config;
}

async function supabaseRows<T>(table: string, query: URLSearchParams) {
  const { url, key } = supabase();
  const rows = await supabaseJson(url, key, `rest/v1/${table}?${query}`) as T[];
  if (!Array.isArray(rows)) throw new Error(`Supabase returned an invalid ${table} response.`);
  return rows;
}

async function supabaseUpdate(table: string, filters: Record<string, string | number | null>, values: object) {
  const { url, key } = supabase();
  const query = new URLSearchParams({ select: "visit_id" });
  for (const [column, value] of Object.entries(filters)) {
    query.set(column, value === null ? "is.null" : `eq.${value}`);
  }
  const rows = await supabaseJson(url, key, `rest/v1/${table}?${query}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(values)
  }) as { visit_id: string }[];
  if (!Array.isArray(rows)) throw new Error("Supabase returned an invalid update response.");
  return rows.length > 0;
}

function makeCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(10)),
    (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

const json = (payload: object, status = 200) =>
  Response.json(payload, { status, headers: { "Cache-Control": "no-store" } });

const problem = (message: string, status: number) => json({ error: message }, status);
const unknownVisit = () => problem("この受付コードの物語が見つかりません。コードを確認してください。", 404);

async function lookup(code: string) {
  if (!CODE.test(code)) return null;
  code = code.toUpperCase();
  const config = getSupabaseConfig();
  let visit: VisitRow | null;
  let poem: PoemRow | null;
  if (config) {
    const query = new URLSearchParams({ select: "*", code: `eq.${code}`, limit: "1" });
    const rows = await supabaseRows<VisitRow>("visitor_ID", query);
    visit = rows[0] ?? null;
    if (!visit) return null;
    poem = (await supabaseRows<PoemRow>("generated-poems", new URLSearchParams({
      select: "*", visit_id: `eq.${visit.id}`, limit: "1"
    })))[0] ?? null;
  } else {
    visit = await db().prepare('SELECT * FROM "visitor_ID" WHERE code = ?').bind(code).first<VisitRow>();
    if (!visit) return null;
    poem = await db().prepare('SELECT * FROM "generated-poems" WHERE visit_id = ?').bind(visit.id).first<PoemRow>();
  }
  return { ...visit, revision: poem?.revision ?? 0, poem_work: poem?.poem_work ?? null,
    legacy_poem: poem?.legacy_poem ?? null, poem_exists: Boolean(poem) };
}

export async function readStudents() {
  const config = getSupabaseConfig();
  const values = config
    ? await supabaseRows<{ data: Student }>("students",
      new URLSearchParams({ select: "data", order: "code.asc" }))
    : students.map((student) => ({ data: temporaryStudent(student) }));
  return json({ students: values.map(({ data }) => data) });
}

type GenreBackgroundRow = { genre_id: string; image_number: number; storage_path: string };
type GenreRecord = { id: string; label: string; description: string; backgrounds: string[] };

export async function readGenres() {
  const fallback = () => Object.entries(genres).map(([id, [label, description]]) => ({
    id, label, description, backgrounds: genreBackgroundUrls(id) ?? []
  }));
  const config = getSupabaseConfig();
  if (!config) return json({ genres: fallback() });

  const [genreRows, backgroundRows] = await Promise.all([
    supabaseRows<{ id: string; label: string; description: string }>(
      "genres", new URLSearchParams({ select: "id,label,description", order: "id.asc" })
    ),
    supabaseRows<GenreBackgroundRow>(
      "genre_backgrounds",
      new URLSearchParams({ select: "genre_id,image_number,storage_path", order: "image_number.asc" })
    )
  ]);
  const backgrounds = new Map<string, string[]>();
  for (const row of backgroundRows) {
    const url = new URL(
      `/storage/v1/object/public/genre-backgrounds/${encodeStoragePath(row.storage_path)}`,
      `${config.url.replace(/\/+$/, "")}/`
    ).toString();
    const images = backgrounds.get(row.genre_id) ?? [];
    images.push(url);
    backgrounds.set(row.genre_id, images);
  }
  const result: GenreRecord[] = genreRows.map((genre) => ({
    ...genre,
    backgrounds: backgrounds.get(genre.id) ?? genreBackgroundUrls(genre.id) ?? []
  }));
  return json({ genres: result });
}

function present(row: VisitRow): Visit {
  return {
    code: row.code,
    bookId: null,
    revision: row.revision,
    selections: parseJson<Record<string, string>>(row.selections),
    name: row.visitor_name,
    hanakotaba: row.hanakotaba,
    flowers: row.flowers,
    genre: "", genreId: null, genreDescription: "", original: null, drafts: [],
    encounters: [], story: null, final: null, imageStatus: "idle",
    imageMessage: null, imageRetryable: false, imageUrl: null
  };
}

async function ensureVisitorField(row: VisitRow, field: "hanakotaba" | "flowers") {
  if (!Object.hasOwn(row, field)) throw new Error(`Missing ${field} database migration.`);
  if (row[field]) return row[field];
  const value = await (field === "hanakotaba" ? generateHanakotaba : generateFlower)({
    ...geminiStoryConfig(), selections: parseJson<Record<string, string>>(row.selections)
  });
  if (getSupabaseConfig()) {
    const { url, key } = supabase();
    const query = new URLSearchParams({ select: field, id: `eq.${row.id}`, [field]: "is.null" });
    const result = await supabaseJson(url, key, `rest/v1/visitor_ID?${query}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ [field]: value })
    }) as Record<typeof field, string>[];
    if (!Array.isArray(result)) throw new Error("Supabase returned an invalid visitor update.");
    if (result[0]) return result[0][field];
  } else {
    const result = await db().prepare(`UPDATE "visitor_ID" SET ${field} = ? WHERE id = ? AND ${field} IS NULL`)
      .bind(value, row.id).run();
    if (result.meta.changes) return value;
  }
  const latest = await lookup(row.code);
  if (!latest?.[field]) throw new Error(`Could not save visitor ${field}.`);
  return latest[field];
}

async function presentCreatedVisit(row: VisitRow) {
  try {
    const hanakotaba = await ensureVisitorField(row, "hanakotaba");
    const flowers = await ensureVisitorField(row, "flowers");
    return json({ visit: present({ ...row, hanakotaba, flowers }) }, 201);
  } catch (error) {
    if (!(error instanceof GeminiStoryError)) throw error;
    console.error("visitor_flower_generation_failed", { status: error.status, reason: error.message });
    return problem("花または花言葉を作成できませんでした。もう一度お試しください。", 503);
  }
}

export async function createVisit(request: Request) {
  const input = await request.json().catch(() => null) as {
    selections?: Visit["selections"]; requestKey?: string; name?: string;
  } | null;
  if (!input?.selections || !validSelections(input.selections) ||
      typeof input.requestKey !== "string" || !UUID.test(input.requestKey)) {
    return problem("4つの項目からひとつずつ選んでください。", 400);
  }
  const name = typeof input.name === "string" ? input.name.trim().replace(/ +/g, " ") : "来場者";
  if ([...name].length < 1 || [...name].length > 16 || !/^[\p{L}\p{M}\p{N} 　・ー'-]+$/u.test(name)) {
    return problem("呼び名は、ひらがな・カタカナ・漢字・英数字などで16文字以内にしてください。", 400);
  }
  const config = getSupabaseConfig();
  if (config) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const values = {
        id: crypto.randomUUID(),
        code: makeCode(),
        creation_key: input.requestKey,
        selections: JSON.stringify(input.selections),
        visitor_name: name,
        revision: 0
      };
      const query = new URLSearchParams({ on_conflict: "creation_key" });
      let created: VisitRow[] = [];
      try {
        created = await supabaseJson(config.url, config.key, `rest/v1/visitor_ID?${query}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=representation" },
          body: JSON.stringify(values)
        }) as VisitRow[];
      } catch (error) {
        if (error instanceof SupabaseRequestError && error.status === 409) continue;
        throw error;
      }
      if (!Array.isArray(created)) throw new Error("Supabase returned an invalid visit creation response.");
      const row = created[0] ?? (await supabaseRows<VisitRow>("visitor_ID",
        new URLSearchParams({ select: "*", creation_key: `eq.${input.requestKey}`, limit: "1" })))[0];
      if (row) return presentCreatedVisit(row);
    }
    return problem("IDを作成できませんでした。もう一度お試しください。", 503);
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    await db().prepare(`
      INSERT OR IGNORE INTO "visitor_ID"
        (id, code, creation_key, selections, visitor_name)
      VALUES (?, ?, ?, ?, ?)
    `).bind(crypto.randomUUID(), makeCode(), input.requestKey,
      JSON.stringify(input.selections), name).run();
    const row = await db().prepare('SELECT * FROM "visitor_ID" WHERE creation_key = ?')
      .bind(input.requestKey).first<VisitRow>();
    if (row) return presentCreatedVisit(row);
  }
  return problem("IDを作成できませんでした。もう一度お試しください。", 503);
}

export async function readVisit(code: string) {
  try {
    const row = await lookup(code);
    return row ? json({ visit: present(row) }) : unknownVisit();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return problem(`この受付コードを確認できません: ${message}`, 503);
  }
}

export async function readBoothVisitor(request: Request) {
  const key = env.BOOTH_API_KEY?.trim();
  if (!key || key.length < 32) {
    return problem("Booth API is not configured with a key of at least 32 characters.", 503);
  }
  const authorization = request.headers.get("authorization") ?? "";
  const candidate = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const encoder = new TextEncoder();
  const [expected, supplied] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(key)),
    crypto.subtle.digest("SHA-256", encoder.encode(candidate))
  ]);
  const left = new Uint8Array(expected);
  const right = new Uint8Array(supplied);
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  if (difference !== 0 || !candidate) return problem("Unauthorized.", 401);
  const input = await request.json().catch(() => null) as { code?: unknown } | null;
  if (typeof input?.code !== "string" || !CODE.test(input.code)) return problem("Invalid visitor code.", 400);
  const row = await lookup(input.code);
  if (!row) return problem("Visitor not found.", 404);
  return json({ visitor: { code: row.code, name: row.visitor_name, selections: parseJson<Record<string, string>>(row.selections) } });
}

async function chapterStudents(includeTemporary = false) {
  if (!getSupabaseConfig()) return students.map(temporaryStudent);
  const values = await supabaseRows<{ code: string; booth: string; data: Student }>("students",
    new URLSearchParams({ select: "code,booth,data", order: "code.asc" }));
  const registered = values.map(({ code, booth, data }) => ({ ...data, code, booth }));
  if (!includeTemporary) return registered;
  const byCode = new Map(registered.map((student) => [student.code, student]));
  for (const student of students) {
    if (!byCode.has(student.code)) byCode.set(student.code, temporaryStudent(student));
  }
  return [...byCode.values()];
}

async function recommendedStudents(row: VisitRow, code: string, includeTemporary: boolean) {
  const candidates = secondChapterCandidates(parseJson<Record<string, string>>(row.selections), await chapterStudents(includeTemporary), includeTemporary,
    recommendationRandom(`${code}:second`));
  return candidates.length ? candidates : null;
}

type StudentPhraseRow = { code: string; data: Student; hanakotaba: string | null; flowers: string | null };

async function savedStudentHanakotaba(code: string, selections: Record<string, string>) {
  let row: StudentPhraseRow | null;
  if (getSupabaseConfig()) {
    const query = new URLSearchParams({ select: "code,data,hanakotaba,flowers", code: `eq.${code}`, limit: "1" });
    row = (await supabaseRows<StudentPhraseRow>("students", query))[0] ?? null;
  } else {
    const saved = await db().prepare("SELECT code, data, hanakotaba, flowers FROM students WHERE code = ?")
      .bind(code).first<{ code: string; data: string; hanakotaba: string | null; flowers: string | null }>();
    row = saved ? { ...saved, data: JSON.parse(saved.data) as Student } : null;
  }
  if (!row?.data.selections ||
      Object.entries(selections).some(([id, value]) => row.data.selections?.[id] !== value)) return null;
  return { hanakotaba: row.hanakotaba, flowers: row.flowers };
}

async function ensureStudentField(work: Pick<PoemWork, "studentCode" | "studentSelections" | "temporary">, field: "hanakotaba" | "flowers") {
  const selected = students.find((student) => student.code === work.studentCode);
  const config = getSupabaseConfig();
  let row: StudentPhraseRow | null;
  if (config) {
    const query = new URLSearchParams({ select: "code,data,hanakotaba,flowers", code: `eq.${work.studentCode}`, limit: "1" });
    row = (await supabaseRows<StudentPhraseRow>("students", query))[0] ?? null;
    if (!row && work.temporary) {
      if (!selected) throw new Error("Temporary student is not registered.");
      await supabaseJson(config.url, config.key, "rest/v1/students?on_conflict=code", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=minimal" },
        body: JSON.stringify({ code: selected.code, booth: selected.booth, data: temporaryStudent(selected) })
      });
      row = (await supabaseRows<StudentPhraseRow>("students", query))[0] ?? null;
    }
  } else {
    if (!selected) throw new Error("Temporary student is not registered.");
    const data = JSON.stringify(temporaryStudent(selected));
    await db().prepare("INSERT OR IGNORE INTO students (code, data) VALUES (?, ?)").bind(work.studentCode, data).run();
    let saved = await db().prepare("SELECT code, data, hanakotaba, flowers FROM students WHERE code = ?")
      .bind(work.studentCode).first<{ code: string; data: string; hanakotaba: string | null; flowers: string | null }>();
    if (saved && saved.data !== data) {
      await db().prepare("UPDATE students SET data = ?, hanakotaba = NULL, flowers = NULL WHERE code = ? AND data = ?")
        .bind(data, work.studentCode, saved.data).run();
      saved = await db().prepare("SELECT code, data, hanakotaba, flowers FROM students WHERE code = ?")
        .bind(work.studentCode).first<{ code: string; data: string; hanakotaba: string | null; flowers: string | null }>();
    }
    row = saved ? { ...saved, data: JSON.parse(saved.data) as Student } : null;
  }
  if (!row || !row.data.selections ||
      Object.entries(work.studentSelections).some(([id, value]) => row?.data.selections?.[id] !== value)) {
    throw new GeminiStoryError(409, "Student profile changed.");
  }
  if (!Object.hasOwn(row, field)) throw new Error(`Missing student ${field} database migration.`);
  if (row[field]) return row[field];
  const value = await (field === "hanakotaba" ? generateHanakotaba : generateFlower)({
    ...geminiStoryConfig(), selections: work.studentSelections
  });
  if (config) {
    const query = new URLSearchParams({
      select: field, code: `eq.${row.code}`, data: `eq.${JSON.stringify(row.data)}`, [field]: "is.null"
    });
    const result = await supabaseJson(config.url, config.key, `rest/v1/students?${query}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ [field]: value })
    }) as Record<typeof field, string>[];
    if (!Array.isArray(result)) throw new Error("Supabase returned an invalid student update.");
    if (result[0]) return result[0][field];
    const current = (await supabaseRows<StudentPhraseRow>("students", new URLSearchParams({
      select: "code,data,hanakotaba,flowers", code: `eq.${row.code}`, limit: "1"
    })))[0];
    if (current?.[field] && JSON.stringify(current.data) === JSON.stringify(row.data)) return current[field];
  } else {
    const updated = await db().prepare(`UPDATE students SET ${field} = ? WHERE code = ? AND data = ? AND ${field} IS NULL`)
      .bind(value, row.code, JSON.stringify(row.data)).run();
    if (updated.meta.changes) return value;
    const current = await db().prepare(`SELECT data, ${field} FROM students WHERE code = ?`)
      .bind(row.code).first<{ data: string } & Record<typeof field, string | null>>();
    if (current?.[field] && current.data === JSON.stringify(row.data)) return current[field];
  }
  throw new GeminiStoryError(409, "Student profile changed.");
}

function presentPoemWork(work: PoemWork) {
  const expired = work.status === "generating" && Date.now() - work.started > POEM_LEASE_MS;
  return {
    status: expired ? "failed" : work.status,
    studentCode: work.studentCode, studentName: work.studentName, studentBooth: work.studentBooth,
    studentSelections: work.studentSelections, temporary: work.temporary,
    title: work.title, text: work.text,
    message: expired ? "詩の生成結果を確認できませんでした。もう一度お試しください。" : work.message
  };
}

async function writePoemWork(row: VisitRow, work: PoemWork) {
  const value = JSON.stringify(work);
  if (getSupabaseConfig()) {
    if (!row.poem_exists) {
      const { url, key } = supabase();
      const result = await supabaseJson(url, key, "rest/v1/generated-poems?on_conflict=visit_id", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify({ visit_id: row.id, revision: 1, poem_work: value })
      }) as PoemRow[];
      if (!Array.isArray(result)) throw new Error("Supabase returned an invalid poem creation response.");
      return result.length > 0;
    }
    return supabaseUpdate("generated-poems", { visit_id: row.id, revision: row.revision }, {
      poem_work: value, revision: row.revision + 1
    });
  }
  if (!row.poem_exists) {
    return Boolean((await db().prepare(
      'INSERT OR IGNORE INTO "generated-poems" (visit_id, revision, poem_work) VALUES (?, 1, ?)'
    ).bind(row.id, value).run()).meta.changes);
  }
  return Boolean((await db().prepare(
    'UPDATE "generated-poems" SET poem_work = ?, revision = ? WHERE visit_id = ? AND revision = ?'
  ).bind(value, row.revision + 1, row.id, row.revision).run()).meta.changes);
}

async function finishPoemWork(code: string, job: string, update: Pick<PoemWork, "status" | "text" | "title" | "message" | "completedAt">) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row?.poem_work) return false;
    const work = parseJson<PoemWork>(row.poem_work);
    if (work.job !== job || work.status !== "generating") return false;
    if (await writePoemWork(row, { ...work, ...update })) return true;
  }
  return false;
}

export async function readPoemExperience(request: Request, code: string) {
  const row = await lookup(code);
  if (!row) return unknownVisit();
  const params = new URL(request.url).searchParams;
  if (params.get("recommend") === "1") {
    const demo = params.get("demo") === "1";
    if (!getSupabaseConfig() && !demo) {
      return problem("学生データベースに接続できません。Vercelの環境変数 SUPABASE_URL と SUPABASE_SECRET_KEY を設定して再デプロイしてください。", 503);
    }
    const candidates = await recommendedStudents(row, code, demo);
    if (!candidates) {
      return problem("学生一覧を読み込みましたが、有効なプロフィールがありません。public.students の data に selections（motivation、interest、action、quality）が保存されているか確認してください。", 409);
    }
    try {
      return json({ candidates: await Promise.all(candidates.map(async ({ studentCode, studentName, selections, temporary, reason, profileIntroduction }) => {
        const saved = await savedStudentHanakotaba(studentCode, selections);
        const flowers = saved?.flowers ?? await ensureStudentField(
          { studentCode, studentSelections: selections, temporary }, "flowers"
        );
        return { studentCode, studentName, selections, temporary, reason, profileIntroduction,
          hanakotaba: saved?.hanakotaba ?? null, flowers };
      })) });
    } catch (error) {
      if (!(error instanceof GeminiStoryError)) throw error;
      console.error("student_flower_generation_failed", { status: error.status, reason: error.message });
      return problem(error.status === 409
        ? "学生のプロフィールが更新されました。もう一度お試しください。"
        : "学生の花を作成できませんでした。もう一度お試しください。", error.status === 409 ? 409 : 503);
    }
  }
  return json({ visit: present(row), poem: row.poem_work ? presentPoemWork(parseJson<PoemWork>(row.poem_work)) : null });
}

export async function createPoemExperience(request: Request, code: string) {
  const input = await request.json().catch(() => null) as { studentCode?: unknown; demo?: unknown; memory?: unknown } | null;
  if (!input || typeof input.studentCode !== "string" ||
      (input.demo !== undefined && typeof input.demo !== "boolean") ||
      (input.memory !== undefined && typeof input.memory !== "string")) {
    return problem("学生と思い出の入力を確認してください。", 400);
  }
  const memory = typeof input.memory === "string" ? input.memory.trim() : "";
  if ([...memory].length > 120 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(memory)) {
    return problem("思い出は120文字以内で入力してください。", 400);
  }
  let reservation: { work: PoemWork; row: VisitRow } | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row) return unknownVisit();
    if (row.poem_work) {
      const current = parseJson<PoemWork>(row.poem_work);
      if (current.status === "ready" ||
          (current.status === "generating" && Date.now() - current.started <= POEM_LEASE_MS)) {
        return json({ poem: presentPoemWork(current) });
      }
    }
    if (!env.GEMINI_API_KEY?.trim()) return problem("Gemini APIキーが設定されていません。管理者にお問い合わせください。", 503);
    if (!getSupabaseConfig() && input.demo !== true) {
      return problem("学生データベースに接続できません。Vercelの環境変数 SUPABASE_URL と SUPABASE_SECRET_KEY を設定して再デプロイしてください。", 503);
    }
    const candidates = await recommendedStudents(row, code, input.demo === true);
    if (!candidates) {
      return problem("学生一覧を読み込みましたが、有効なプロフィールがありません。public.students の data に selections（motivation、interest、action、quality）が保存されているか確認してください。", 409);
    }
    const student = candidates.find((candidate) => candidate.studentCode === input.studentCode);
    if (!student) return problem("学生の推薦が更新されました。もう一度選んでください。", 409);
    const work: PoemWork = {
      status: "generating", job: crypto.randomUUID(), started: Date.now(),
      studentCode: student.studentCode, studentName: student.studentName, studentBooth: student.studentBooth,
      studentSelections: student.selections, temporary: student.temporary
    };
    if (await writePoemWork(row, work)) {
      reservation = { work, row };
      break;
    }
  }
  if (!reservation) return problem("ほかの画面で更新中です。もう一度お試しください。", 409);
  const { work, row } = reservation;
  let generated: { title: string; text: string };
  let generatingPhrase = true;
  try {
    const visitorHanakotaba = await ensureVisitorField(row, "hanakotaba");
    const studentHanakotaba = await ensureStudentField(work, "hanakotaba");
    generatingPhrase = false;
    const result = await generateGeminiStory({
      ...geminiStoryConfig(), stage: "poem", visitorName: row.visitor_name,
      visitorHanakotaba, studentHanakotaba, student: { name: work.studentName }, memory
    });
    generated = result;
  } catch (error) {
    const message = error instanceof GeminiStoryError && error.status === 409
      ? "学生のプロフィールが更新されました。もう一度学生を選んでください。"
      : error instanceof GeminiStoryError && error.status === 429
      ? "Geminiの利用上限に達しました。時間をおいて再試行してください。"
      : generatingPhrase ? "花言葉を生成できませんでした。もう一度お試しください。"
        : "詩を生成できませんでした。もう一度お試しください。";
    if (!await finishPoemWork(code, work.job, { status: "failed", message })) {
      console.error("poem_work_state_save_failed");
      return problem("詩の生成状態を保存できませんでした。管理者にお問い合わせください。", 503);
    }
    if (!(error instanceof GeminiStoryError)) throw error;
    console.error("poem_work_generation_failed", { status: error.status, reason: error.message });
    return problem(message, error.status === 409 ? 409 : error.status === 429 || error.status === 503 ? 503 : error.status === 504 ? 504 : 502);
  }
  const completedAt = Date.now();
  if (!await finishPoemWork(code, work.job, { status: "ready", ...generated, completedAt })) {
    console.error("poem_work_state_save_failed");
    return problem("詩の保存を確認できませんでした。管理者にお問い合わせください。", 503);
  }
  return json({ poem: presentPoemWork({ ...work, status: "ready", ...generated, completedAt }) });
}

export async function readPoemGallery() {
  type GalleryRow = Pick<VisitRow, "id" | "visitor_name" | "poem_work" | "legacy_poem"> & { created_at?: string };
  type VisitorMeta = { id: string; visitor_name: string; created_at?: string };
  try {
    let rows: GalleryRow[];
    if (getSupabaseConfig()) {
      const poemRows: PoemRow[] = [];
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        const page = await supabaseRows<PoemRow>("generated-poems", new URLSearchParams({
          select: "visit_id,poem_work,legacy_poem",
          order: "visit_id.asc", limit: String(pageSize), offset: String(offset)
        }));
        poemRows.push(...page);
        if (page.length < pageSize) break;
      }
      const visitIds = Array.from(new Set(poemRows.map((poem) => poem.visit_id).filter(Boolean)));
      const visitorsById = new Map<string, VisitorMeta>();
      const chunkSize = 200;
      for (let i = 0; i < visitIds.length; i += chunkSize) {
        const chunk = visitIds.slice(i, i + chunkSize);
        const visitors = await supabaseRows<VisitorMeta>("visitor_ID", new URLSearchParams({
          select: "id,visitor_name,created_at",
          id: `in.(${chunk.join(",")})`
        }));
        for (const visitor of visitors) visitorsById.set(visitor.id, visitor);
      }
      rows = [];
      for (const poem of poemRows) {
        const visitor = visitorsById.get(poem.visit_id);
        if (!visitor) continue;
        rows.push({
          id: poem.visit_id,
          visitor_name: visitor.visitor_name,
          created_at: visitor.created_at,
          poem_work: poem.poem_work,
          legacy_poem: poem.legacy_poem
        });
      }
    } else {
      rows = (await db().prepare(`SELECT visitor.id, visitor.visitor_name, poem.poem_work, poem.legacy_poem
        FROM "generated-poems" AS poem JOIN "visitor_ID" AS visitor ON visitor.id = poem.visit_id`).all<GalleryRow>()).results;
    }
    const poems: { id: string; author: string; title: string | null; text: string; completedAt: number }[] = [];
    for (const row of rows) {
      const work = row.poem_work ? parseJson<PoemWork | null>(row.poem_work) : null;
      const previous = row.legacy_poem ? parseJson<{ poem?: ChapterPoem } | null>(row.legacy_poem)?.poem ?? null : null;
      const createdAt = row.created_at ? Date.parse(row.created_at) || 0 : 0;
      if (work?.status === "ready" && work.text?.trim()) {
        poems.push({ id: `${row.id}-poem`, author: row.visitor_name, title: work.title || null,
          text: work.text, completedAt: work.completedAt ?? work.started ?? createdAt });
      }
      if (previous?.status === "ready" && previous.text?.trim()) {
        poems.push({ id: `${row.id}-previous`, author: row.visitor_name, title: previous.title || null,
          text: previous.text, completedAt: previous.completedAt ?? previous.started ?? createdAt });
      }
    }
    poems.sort((a, b) => b.completedAt - a.completedAt || a.id.localeCompare(b.id));
    return json({ poems: poems.map(({ author, title, text }) => ({ author, title, text })) });
  } catch (error) {
    console.error("poem_gallery_read_failed", error);
    return problem("詩を読み込めませんでした。", 503);
  }
}

function geminiStoryConfig() {
  return {
    apiKey: env.GEMINI_API_KEY?.trim() ?? "",
    model: env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"
  };
}

export async function changeVisit(request: Request) {
  const input = await request.json().catch(() => null) as { action?: string; studentCode?: string } | null;
  if (input?.action === "start" || input?.action === "encounter" || input?.action === "finish" || input?.action === "generate-image") {
    return problem("小説の新規生成は終了しました。第二章の詩をご利用ください。", 410);
  }
  return problem("操作を確認できません。", 400);
}

export function retiredNovel() {
  return problem("小説の機能は終了しました。詩のギャラリーをご利用ください。", 410);
}
