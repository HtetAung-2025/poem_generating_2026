import { env } from "cloudflare:workers";
import { CloudflareImageError, generateNovelImage } from "./cloudflare-image.mjs";
import { buildIllustrationPrompt } from "./illustration-prompt.mjs";
import { genreBackgroundUrls } from "./genre-background.mjs";
import { uniqueNaturalBookTitle } from "./book-title.mjs";
import { GeminiStoryError, generateGeminiStory } from "./gemini-story.mjs";
import { secondChapterCandidates, temporaryStudent } from "./second-chapter.mjs";
import { getSupabaseConfig } from "./supabase";
import { SupabaseRequestError, encodeStoragePath, fetchSupabase, supabaseJson } from "./supabase-rest.mjs";
import {
  appendDraft, compose, countCharacters, createOriginal, firstDraft, prepareDrafts
} from "./story.mjs";
import { genres, legacyGenreIds, students, validSelections } from "./story-data.mjs";
import { validStudentSelections } from "./student-profiles.mjs";
import type { Book, Draft, Original, Student, Story, Visit } from "./visit-types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE = /^[A-HJ-NP-Z2-9]{10}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMAGE_OBJECT_PREFIX = "ai-images/";
const IMAGE_STORAGE_BUCKET = "novel-images";
const IMAGE_LEASE_MS = 120_000;
const CHAPTER_LEASE_MS = 90_000;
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

type Illustration = {
  status: "rendering" | "ready" | "failed";
  job?: string;
  started?: number;
  key?: string;
  message?: string;
  retryable?: boolean;
};
type SavedFinalStory = Story & {
  illustration?: Illustration;
};
type ChapterPoem = {
  status: "generating" | "ready" | "failed";
  job?: string;
  started?: number;
  text?: string;
  message?: string;
};
type SecondChapter = {
  genreId: string | null;
  studentCode: string;
  studentName: string;
  studentBooth?: string;
  studentSelections?: Record<string, string>;
  temporary?: boolean;
  fallback?: boolean;
  title: string;
  sections: string[];
  completedAt?: number;
  illustration?: Illustration;
  poem?: ChapterPoem;
};
type ChapterGeneration = { kind: "generating"; job: string; started: number };
type ChapterState = SecondChapter | ChapterGeneration;

function isChapterGeneration(chapter: ChapterState): chapter is ChapterGeneration {
  return "kind" in chapter && chapter.kind === "generating";
}

type VisitRow = {
  id: string;
  code: string;
  selections: string;
  genre: string;
  original: string;
  encounters: string;
  current: string;
  revision: number;
  final_story: string | null;
  visitor_name: string;
  drafts: string;
  finished_at: number | null;
  second_chapter: string | null;
  video_status: "idle" | "pending" | "rendering" | "ready" | "failed";
  video_job: string | null;
  video_started: number | null;
  video_key: string | null;
  video_type: string | null;
};

function db() {
  if (!env.DB) throw new Error("The visit database is unavailable.");
  return env.DB;
}

function bucket() {
  if (!env.BUCKET) throw new Error("The media storage is unavailable.");
  return env.BUCKET;
}

function supabase() {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Supabase is not configured.");
  return config;
}

async function supabaseRows<T>(table: string, query: URLSearchParams) {
  const { url, key } = supabase();
  const rows = await supabaseJson(url, key, `/rest/v1/${table}?${query}`) as T[];
  if (!Array.isArray(rows)) throw new Error(`Supabase returned an invalid ${table} response.`);
  return rows;
}

async function supabaseUpdate(filters: Record<string, string | number | null>, values: object) {
  const { url, key } = supabase();
  const query = new URLSearchParams({ select: "id" });
  for (const [column, value] of Object.entries(filters)) {
    query.set(column, value === null ? "is.null" : `eq.${value}`);
  }
  const rows = await supabaseJson(url, key, `/rest/v1/visits?${query}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(values)
  }) as { id: string }[];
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
const genreIdsByLabel = new Map([
  ...Object.entries(genres).map(([id, [label]]) => [label, id] as const),
  ...Object.entries(legacyGenreIds)
]);

async function lookup(code: string) {
  if (!CODE.test(code)) return null;
  const config = getSupabaseConfig();
  if (config) {
    const query = new URLSearchParams({ select: "*", code: `eq.${code}`, limit: "1" });
    const rows = await supabaseRows<VisitRow>("visits", query);
    return rows[0] ?? null;
  }
  return db().prepare("SELECT * FROM visits WHERE code = ?").bind(code).first<VisitRow>();
}

async function lookupById(id: string) {
  const config = getSupabaseConfig();
  if (config) {
    const rows = await supabaseRows<VisitRow>("visits",
      new URLSearchParams({ select: "*", id: `eq.${id}`, limit: "1" }));
    return rows[0] ?? null;
  }
  return db().prepare("SELECT * FROM visits WHERE id = ?").bind(id).first<VisitRow>();
}

function imageStatus(row: VisitRow, illustration?: Illustration): Visit["imageStatus"] {
  if (!row.final_story) return "idle";
  if (illustration?.status === "ready" && illustration.key?.startsWith(IMAGE_OBJECT_PREFIX)) return "ready";
  if (!env.CLOUDFLARE_ACCOUNT_ID?.trim() || !env.CLOUDFLARE_API_TOKEN?.trim() ||
      (!getSupabaseConfig() && !env.BUCKET)) return "unavailable";
  if (illustration?.status === "rendering") {
    return Date.now() - (illustration.started ?? 0) > IMAGE_LEASE_MS ? "failed" : "rendering";
  }
  if (illustration?.status === "failed") return "failed";
  return "pending";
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

async function findStudent(code?: string) {
  if (!code) return undefined;
  const config = getSupabaseConfig();
  if (!config) {
    const student = students.find((candidate) => candidate.code === code);
    if (!student) return undefined;
    return { ...student, selections: temporaryStudent(student).selections, selectionsTemporary: true };
  }
  const rows = await supabaseRows<{ data: Student }>("students",
    new URLSearchParams({ select: "data", code: `eq.${code}`, limit: "1" }));
  return rows[0]?.data;
}

function visibleDrafts(row: VisitRow, original: Original | null, encounters: Student[]): Draft[] {
  const drafts = JSON.parse(row.drafts) as Draft[];
  if (!original || row.final_story ||
      ([3, 4, 5].includes(original.scene.version) && drafts.length === encounters.length + 1)) {
    return drafts;
  }
  return prepareDrafts(original, encounters, row.visitor_name);
}

function storedGenre(original: Original | null) {
  const scene: unknown = original?.scene;
  if (!scene || typeof scene !== "object" || !("genre" in scene)) return null;
  const genre = scene.genre;
  return genre && typeof genre === "object"
    ? genre as { id?: string; description?: string }
    : null;
}

function present(row: VisitRow): Visit {
  const source = JSON.parse(row.original) as Original | null;
  const genre = storedGenre(source);
  const encounters = JSON.parse(row.encounters) as Student[];
  const drafts = visibleDrafts(row, source, encounters);
  // A started visit exposes only the lines revealed to the reader so far.
  const initial = drafts[0]?.story ?? (source && firstDraft(source, row.visitor_name));
  const { title, body, count, accent, videoLines } = initial ?? {};
  const original = initial ? { title, body, count, accent, videoLines } as Story : null;
  const savedFinal = row.final_story ? JSON.parse(row.final_story) as SavedFinalStory : null;
  const illustration = savedFinal?.illustration;
  const illustratedStatus = imageStatus(row, illustration);
  const final = savedFinal ? {
    title: savedFinal.title, body: savedFinal.body, count: savedFinal.count,
    accent: savedFinal.accent, videoLines: savedFinal.videoLines
  } : null;
  return {
    code: row.code,
    bookId: row.final_story ? row.id : null,
    revision: row.revision,
    selections: JSON.parse(row.selections),
    name: row.visitor_name,
    genre: row.genre,
    genreId: genre?.id ?? genreIdsByLabel.get(row.genre) ?? null,
    genreDescription: genre?.description || "",
    original,
    drafts,
    encounters,
    story: drafts.at(-1)?.story ?? JSON.parse(row.current) as Story | null,
    final,
    imageStatus: illustratedStatus,
    imageMessage: illustratedStatus === "failed"
      ? illustration?.message ?? "生成の応答を確認できませんでした。再試行すると、もう一度利用料金が発生する場合があります。"
      : null,
    imageRetryable: illustratedStatus === "pending" ||
      (illustratedStatus === "failed" && illustration?.retryable !== false),
    imageUrl: illustratedStatus === "ready" ? `/api/visits/${row.code}/image` : null
  };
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
        genre: "",
        original: "null",
        encounters: "[]",
        current: "null",
        revision: 0,
        drafts: "[]",
        video_status: "idle"
      };
      const query = new URLSearchParams({ on_conflict: "creation_key" });
      let created: VisitRow[] = [];
      try {
        created = await supabaseJson(config.url, config.key, `/rest/v1/visits?${query}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=representation" },
          body: JSON.stringify(values)
        }) as VisitRow[];
      } catch (error) {
        if (error instanceof SupabaseRequestError && error.status === 409) continue;
        throw error;
      }
      if (!Array.isArray(created)) throw new Error("Supabase returned an invalid visit creation response.");
      const row = created[0] ?? (await supabaseRows<VisitRow>("visits",
        new URLSearchParams({ select: "*", creation_key: `eq.${input.requestKey}`, limit: "1" })))[0];
      if (row) return json({ visit: present(row) }, 201);
    }
    return problem("IDを作成できませんでした。もう一度お試しください。", 503);
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    await db().prepare(`
      INSERT OR IGNORE INTO visits
        (id, code, creation_key, selections, visitor_name, genre, original, encounters, current)
      VALUES (?, ?, ?, ?, ?, '', 'null', '[]', 'null')
    `).bind(crypto.randomUUID(), makeCode(), input.requestKey,
      JSON.stringify(input.selections), name).run();
    const row = await db().prepare("SELECT * FROM visits WHERE creation_key = ?")
      .bind(input.requestKey).first<VisitRow>();
    if (row) return json({ visit: present(row) }, 201);
  }
  return problem("IDを作成できませんでした。もう一度お試しください。", 503);
}

export async function readVisit(code: string) {
  const row = await lookup(code);
  return row ? json({ visit: present(row) }) : unknownVisit();
}

async function presentChapter(row: VisitRow, chapter: SecondChapter) {
  const illustration = chapter.illustration;
  const ready = illustration?.status === "ready" && illustration.key?.startsWith(IMAGE_OBJECT_PREFIX);
  const expired = illustration?.status === "rendering" && Date.now() - (illustration.started ?? 0) > IMAGE_LEASE_MS;
  const student = chapter.studentBooth == null ? await findStudent(chapter.studentCode) : undefined;
  const studentBooth = chapter.studentBooth ?? student?.booth ??
    (chapter.temporary ? students.find(({ code }) => code === chapter.studentCode)?.booth : undefined) ?? null;
  const poemExpired = chapter.poem?.status === "generating" && Date.now() - (chapter.poem.started ?? 0) > POEM_LEASE_MS;
  return {
    studentCode: chapter.studentCode, studentName: chapter.studentName, studentBooth, temporary: chapter.temporary === true,
    ...(chapter.fallback ? { fallback: true } : {}),
    title: chapter.title, sections: chapter.sections,
    poem: poemExpired ? { status: "failed", message: "詩の生成結果を確認できませんでした。もう一度お試しください。" } :
      chapter.poem ? { status: chapter.poem.status, text: chapter.poem.text, message: chapter.poem.message } : null,
    imageStatus: ready ? "ready" : expired ? "failed" : illustration?.status ?? "pending",
    imageMessage: expired ? "生成結果を確認できませんでした。重複課金を避けるため再試行を停止しました。" : illustration?.message ?? null,
    imageRetryable: !expired && illustration?.retryable !== false,
    imageUrl: ready ? `/api/visits/${row.code}/second-chapter/image` : null,
  };
}

async function chapterStudents(includeTemporary = false) {
  if (!getSupabaseConfig()) return students.map(temporaryStudent);
  const values = await supabaseRows<{ data: Student }>("students",
    new URLSearchParams({ select: "data", order: "code.asc" }));
  const registered = values.map(({ data }) => data);
  if (!includeTemporary) return registered;
  const byCode = new Map(registered.map((student) => [student.code, student]));
  for (const student of students) {
    if (!byCode.has(student.code)) byCode.set(student.code, temporaryStudent(student));
  }
  return [...byCode.values()];
}

export async function readSecondChapter(request: Request, code: string) {
  const row = await lookup(code);
  if (!row) return unknownVisit();
  if (!Object.hasOwn(row, "second_chapter")) {
    console.error("second_chapter_schema_missing");
    return problem("第二章のデータベース設定が必要です。管理者にマイグレーションの適用を依頼してください。", 503);
  }
  const chapter = row.second_chapter ? JSON.parse(row.second_chapter) as ChapterState : null;
  if (chapter && isChapterGeneration(chapter)) {
    if (Date.now() - chapter.started <= CHAPTER_LEASE_MS) return problem("小説を生成中です。しばらくしてから開き直してください。", 409);
    return json({ visit: present(row), chapter: null, message: "前回の生成が中断されました。もう一度小説をつくってください。" });
  }
  const searchParams = new URL(request.url).searchParams;
  const includeTemporary = searchParams.get("demo") === "1";
  if (searchParams.get("recommend") === "1") {
    const candidates = secondChapterCandidates(JSON.parse(row.selections), await chapterStudents(includeTemporary), includeTemporary,
      recommendationRandom(`${code}:second`));
    if (candidates.length < 3) {
      return problem("思考・行動パターンと持ち味が異なる学生が3人未満です。デモモードを使うか、スタッフに学生情報の登録を依頼してください。", 409);
    }
    return json({ candidates: candidates.map(({ studentCode, studentName, selections, temporary, reason, profileIntroduction }) =>
      ({ studentCode, studentName, selections, temporary, reason, profileIntroduction })) });
  }
  return json({ visit: present(row), chapter: chapter ? await presentChapter(row, chapter) : null });
}

async function writeSecondChapter(row: VisitRow, chapter: ChapterState | null) {
  const secondChapter = chapter ? JSON.stringify(chapter) : null;
  if (getSupabaseConfig()) {
    return supabaseUpdate({ id: row.id, revision: row.revision }, {
      second_chapter: secondChapter, revision: row.revision + 1
    });
  }
  return Boolean((await db().prepare(`
    UPDATE visits SET second_chapter = ?, revision = ? WHERE id = ? AND revision = ?
  `).bind(secondChapter, row.revision + 1, row.id, row.revision).run()).meta.changes);
}

async function updateChapterPoem(code: string, job: string, poem: ChapterPoem) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row?.second_chapter) return false;
    const chapter = JSON.parse(row.second_chapter) as ChapterState;
    if (isChapterGeneration(chapter) || chapter.poem?.job !== job) return false;
    if (await writeSecondChapter(row, { ...chapter, poem })) return true;
  }
  return false;
}

export async function generateSecondChapterPoem(code: string, input: unknown = "") {
  if (typeof input !== "string" || [...input.trim()].length > 120 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(input)) {
    return problem("思い出は120文字以内で入力してください。", 400);
  }
  const memory = input.trim();
  if (!env.GEMINI_API_KEY?.trim()) return problem("Gemini APIキーが設定されていません。管理者にお問い合わせください。", 503);
  let reservation: { row: VisitRow; chapter: SecondChapter; job: string; studentSelections: Record<string, string> } | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row?.second_chapter) return problem("先に小説を完成させてください。", 409);
    const chapter = JSON.parse(row.second_chapter) as ChapterState;
    if (isChapterGeneration(chapter)) return problem("先に小説の生成が完了するまでお待ちください。", 409);
    if (chapter.poem?.status === "ready" ||
        (chapter.poem?.status === "generating" && Date.now() - (chapter.poem.started ?? 0) <= POEM_LEASE_MS)) {
      return json({ chapter: await presentChapter(row, chapter) });
    }
    let studentSelections = chapter.studentSelections;
    if (!studentSelections) {
      const temporary = chapter.temporary && students.find(({ code }) => code === chapter.studentCode);
      const student = temporary ? temporaryStudent(temporary) :
        chapter.temporary ? undefined : await findStudent(chapter.studentCode);
      studentSelections = student?.selections ?? undefined;
    }
    if (!studentSelections || !validStudentSelections(studentSelections)) {
      return problem("選んだ学生のプロフィールを確認できません。スタッフにお問い合わせください。", 409);
    }
    const job = crypto.randomUUID();
    if (await writeSecondChapter(row, { ...chapter, poem: { status: "generating", job, started: Date.now() } })) {
      reservation = { row, chapter, job, studentSelections };
      break;
    }
  }
  if (!reservation) return problem("ほかの画面で更新中です。もう一度お試しください。", 409);
  const { row, chapter, job, studentSelections } = reservation;
  let text: string;
  try {
    const result = await generateGeminiStory({
      ...geminiStoryConfig(), stage: "poem", visitorName: row.visitor_name,
      student: { name: chapter.studentName, selections: studentSelections }, memory,
      draft: memory ? undefined : chapter.sections.join("\n\n")
    });
    text = result.text;
  } catch (error) {
    if (!(error instanceof GeminiStoryError)) {
      if (!await updateChapterPoem(code, job, { status: "failed", message: "詩を生成できませんでした。もう一度お試しください。" })) {
        console.error("second_chapter_poem_state_save_failed");
      }
      throw error;
    }
    console.error("second_chapter_poem_generation_failed", { status: error.status, reason: error.message });
    const message = error.status === 429 ? "Geminiの利用上限に達しました。時間をおいて再試行してください。" :
      "詩を生成できませんでした。もう一度お試しください。";
    if (!await updateChapterPoem(code, job, { status: "failed", message })) {
      console.error("second_chapter_poem_state_save_failed");
      return problem("詩の生成状態を保存できませんでした。管理者にお問い合わせください。", 503);
    }
    return problem(message, error.status === 429 ? 503 : 502);
  }
  if (!await updateChapterPoem(code, job, { status: "ready", text })) {
    console.error("second_chapter_poem_state_save_failed");
    return problem("詩の保存を確認できませんでした。管理者にお問い合わせください。", 503);
  }
  const latest = await lookup(code);
  if (!latest?.second_chapter) return problem("小説の読み込みに失敗しました。", 503);
  return json({ chapter: await presentChapter(latest, JSON.parse(latest.second_chapter) as SecondChapter) });
}

async function finishChapterGeneration(code: string, job: string, chapter: SecondChapter | null) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row?.second_chapter) return false;
    const current = JSON.parse(row.second_chapter) as ChapterState;
    if (!isChapterGeneration(current) || current.job !== job) return false;
    if (await writeSecondChapter(row, chapter)) return true;
  }
  return false;
}

async function createSecondChapterOpening(code: string, food: string) {
  if (!env.GEMINI_API_KEY?.trim()) return problem("Gemini APIキーが設定されていません。管理者にお問い合わせください。", 503);
  let reservation: { job: string } | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row) return unknownVisit();
    if (!Object.hasOwn(row, "second_chapter")) {
      console.error("second_chapter_schema_missing");
      return problem("第二章のデータベース設定が必要です。管理者にマイグレーションの適用を依頼してください。", 503);
    }
    if (row.second_chapter) {
      const current = JSON.parse(row.second_chapter) as ChapterState;
      if (!isChapterGeneration(current)) return problem("この小説はすでに完成しています。", 409);
      if (Date.now() - current.started <= CHAPTER_LEASE_MS) return problem("小説を生成中です。しばらくしてから開き直してください。", 409);
    }
    const job = crypto.randomUUID();
    if (await writeSecondChapter(row, { kind: "generating", job, started: Date.now() })) {
      reservation = { job };
      break;
    }
  }
  if (!reservation) return problem("ほかの画面で更新中です。もう一度お試しください。", 409);

  let generated: { title: string; text: string };
  try {
    const story = await generateGeminiStory({
      ...geminiStoryConfig(), stage: "second-opening", favorites: { food }
    });
    if (!story.title) throw new GeminiStoryError(502, "Gemini opening title is missing.");
    const sections = story.text.split("\n\n");
    if (sections.length !== 2) throw new GeminiStoryError(502, "Gemini opening must contain two paragraphs.");
    generated = story;
  } catch (error) {
    if (!await finishChapterGeneration(code, reservation.job, null)) {
      console.error("second_chapter_opening_release_failed");
      return problem("生成状態を解除できませんでした。しばらくしてからもう一度お試しください。", 503);
    }
    if (!(error instanceof GeminiStoryError)) throw error;
    const configuredModel = env.GEMINI_MODEL?.trim();
    const model = !configuredModel ? "default" :
      configuredModel === "gemini-3.1-flash-lite" ? "gemini-3.1-flash-lite" :
      configuredModel === "gemini-2.5-flash" ? "gemini-2.5-flash" : "other";
    console.error("second_chapter_opening_gemini_failed", { status: error.status, model });
    if (error.status === 401 || error.status === 403) return problem("Gemini APIキーまたはアクセス権を確認してください。", 502);
    if (error.status === 429) return problem("Geminiの利用上限に達しました。時間をおいて再試行してください。", 503);
    if (error.status === 504) return problem("Geminiへの接続がタイムアウトしました。もう一度お試しください。", 504);
    return problem("Geminiで小説の導入を生成できませんでした。もう一度お試しください。", 502);
  }
  if (!await finishChapterGeneration(code, reservation.job, null)) {
    console.error("second_chapter_opening_release_failed");
    return problem("生成状態を解除できませんでした。しばらくしてからもう一度お試しください。", 503);
  }
  return json({ opening: { title: generated.title, sections: generated.text.split("\n\n") } });
}

export async function createSecondChapter(request: Request, code: string) {
  const input = await request.json().catch(() => null) as {
    stage?: string; studentCode?: string; demo?: boolean;
    food?: string; opening?: { title?: string; sections?: string[] }
  } | null;
  if (input?.stage === "opening") {
    const food = typeof input.food === "string" ? input.food.trim() : "";
    if (!food || [...food].length > 40 || /[\u0000-\u001f]/u.test(food)) {
      return problem("好きな食べ物を40文字以内で入力してください。", 400);
    }
    return createSecondChapterOpening(code, food);
  }
  if (input?.stage !== undefined && input.stage !== "complete") {
    return problem("小説の生成段階を確認してください。", 400);
  }
  if (input?.opening !== undefined && input.stage !== "complete") {
    return problem("小説の生成段階を確認してください。", 400);
  }
  if (typeof input?.studentCode !== "string") {
    return problem("学生を選んでください。", 400);
  }
  if (input.demo !== undefined && typeof input.demo !== "boolean") return problem("デモモードの指定を確認してください。", 400);
  const food = typeof input.food === "string" ? input.food.trim() : "";
  const opening = input.opening;
  const openingSections = Array.isArray(opening?.sections) ? opening.sections : null;
  if (input.stage === "complete" && (!opening || !openingSections || openingSections.length !== 2 ||
      typeof openingSections[0] !== "string" || typeof openingSections[1] !== "string" ||
      typeof opening.title !== "string" || !opening.title.trim() || [...opening.title].length > 24 ||
      openingSections.some((section) => typeof section !== "string" || !section.trim() ||
        /[\r\n]/u.test(section) || [...section].length > 120) ||
      countCharacters(openingSections.join("\n\n")) < 70 || countCharacters(openingSections.join("\n\n")) > 120 ||
      !food || [...food].length > 40 || /[\u0000-\u001f]/u.test(food) || !openingSections.join("").includes(food))) {
    return problem("小説の導入と好きな食べ物を確認してください。", 400);
  }
  let reservation: {
    job: string;
    fallbackStory: { title: string; sections: string[] };
    student: { studentCode: string; studentName: string; studentBooth: string; selections: Record<string, string>; temporary: boolean };
  } | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row) return unknownVisit();
    if (!Object.hasOwn(row, "second_chapter")) {
      console.error("second_chapter_schema_missing");
      return problem("第二章のデータベース設定が必要です。管理者にマイグレーションの適用を依頼してください。", 503);
    }
    if (row.second_chapter) {
      const current = JSON.parse(row.second_chapter) as ChapterState;
      if (!isChapterGeneration(current)) return json({ chapter: await presentChapter(row, current) });
      if (Date.now() - current.started <= CHAPTER_LEASE_MS) return problem("小説を生成中です。しばらくしてから開き直してください。", 409);
    }
    const includeTemporary = input.demo === true;
    const visitorSelections = JSON.parse(row.selections) as Record<string, string>;
    const candidates = secondChapterCandidates(visitorSelections, await chapterStudents(includeTemporary), includeTemporary,
      recommendationRandom(`${code}:second`));
    if (candidates.length < 3) {
      return problem("思考・行動パターンと持ち味が異なる学生が3人未満です。デモモードを使うか、スタッフに学生情報の登録を依頼してください。", 409);
    }
    const selected = candidates.find((candidate) => candidate.studentCode === input.studentCode);
    if (!selected) return problem("学生の推薦が更新されました。もう一度選んでください。", 409);
    if (!selected.selections) return problem("学生のプロフィールが不完全です。", 409);
    if (!env.GEMINI_API_KEY?.trim()) return problem("Gemini APIキーが設定されていません。管理者にお問い合わせください。", 503);
    const job = crypto.randomUUID();
    if (await writeSecondChapter(row, { kind: "generating", job, started: Date.now() })) {
      reservation = {
        job,
        fallbackStory: selected.story,
        student: { ...selected, selections: selected.selections }
      };
      break;
    }
  }
  if (!reservation) return problem("ほかの画面で更新中です。もう一度お試しください。", 409);
  let generated: { title: string; text: string };
  try {
    const story = await generateGeminiStory({
      ...geminiStoryConfig(), stage: "second",
      student: {
        name: reservation.student.studentName, selections: reservation.student.selections
      },
      opening: openingSections ? openingSections.join("\n\n") : undefined,
      favorites: food ? { food } : undefined,
    });
    if (!story.title) throw new GeminiStoryError(502, "Gemini title is missing.");
    generated = { title: story.title, text: story.text };
  } catch (error) {
    if (!(error instanceof GeminiStoryError)) {
      if (!await finishChapterGeneration(code, reservation.job, null)) {
        console.error("second_chapter_generation_release_failed");
        return problem("生成状態を解除できませんでした。しばらくしてからもう一度お試しください。", 503);
      }
      throw error;
    }
    const configuredModel = env.GEMINI_MODEL?.trim();
    const model = !configuredModel ? "default" :
      configuredModel === "gemini-3.1-flash-lite" ? "gemini-3.1-flash-lite" :
      configuredModel === "gemini-2.5-flash" ? "gemini-2.5-flash" : "other";
    console.error("second_chapter_gemini_failed", { status: error.status, model });
    if (!openingSections && error.status >= 500 && error.status <= 599) {
      const fallbackChapter: SecondChapter = {
        genreId: null, studentCode: reservation.student.studentCode, studentName: reservation.student.studentName, studentBooth: reservation.student.studentBooth,
        studentSelections: reservation.student.selections, temporary: reservation.student.temporary, fallback: true,
        title: reservation.fallbackStory.title, sections: reservation.fallbackStory.sections,
        completedAt: Date.now()
      };
      if (!await finishChapterGeneration(code, reservation.job, fallbackChapter)) {
        console.error("second_chapter_fallback_save_failed");
        return problem("小説の保存を確認できませんでした。管理者にお問い合わせください。", 503);
      }
      const saved = await lookup(code);
      if (!saved) return unknownVisit();
      return json({ chapter: await presentChapter(saved, fallbackChapter) });
    }
    if (!await finishChapterGeneration(code, reservation.job, null)) {
      console.error("second_chapter_generation_release_failed");
      return problem("生成状態を解除できませんでした。しばらくしてからもう一度お試しください。", 503);
    }
    if (error.status === 401 || error.status === 403) return problem("Gemini APIキーまたはアクセス権を確認してください。", 502);
    if (error.status === 429) return problem("Geminiの利用上限に達しました。時間をおいて再試行してください。", 503);
    if (error.status === 504) return problem("Geminiへの接続がタイムアウトしました。もう一度お試しください。", 504);
    return problem("Geminiで小説を生成できませんでした。もう一度お試しください。", 502);
  }
  const chapter: SecondChapter = {
    genreId: null, studentCode: reservation.student.studentCode, studentName: reservation.student.studentName, studentBooth: reservation.student.studentBooth,
    studentSelections: reservation.student.selections, temporary: reservation.student.temporary, title: generated.title, sections: generated.text.split("\n\n"),
    completedAt: Date.now()
  };
  if (!await finishChapterGeneration(code, reservation.job, chapter)) {
    console.error("second_chapter_generation_save_failed");
    return problem("生成した小説を保存できませんでした。管理者にお問い合わせください。", 503);
  }
  const saved = await lookup(code);
  if (!saved) return unknownVisit();
  return json({ chapter: await presentChapter(saved, chapter) });
}

export async function readBooks(request?: Request) {
  const code = request?.headers.get("X-Visitor-Code") ?? "";
  const config = getSupabaseConfig();
  if (config) {
    const rows = await supabaseRows<Pick<VisitRow, "id" | "code" | "final_story" | "visitor_name" | "genre" | "original">>(
      "visits",
      new URLSearchParams({
        select: "id,code,final_story,visitor_name,genre,original",
        final_story: "not.is.null",
        order: "finished_at.desc.nullslast,created_at.desc"
      })
    );
    const books = rows.map((row, index) => {
      const story = JSON.parse(row.final_story!) as Story;
      const saved = JSON.parse(row.final_story!) as SavedFinalStory;
      const original = row.original ? JSON.parse(row.original) as Original | null : null;
      const genreId = storedGenre(original)?.id
        ?? genreIdsByLabel.get(row.genre)
        ?? null;
      return {
        id: row.id,
        number: rows.length - index,
        title: story.title,
        author: row.visitor_name,
        genre: row.genre,
        genreId,
        coverUrl: saved.illustration?.status === "ready" &&
          saved.illustration.key?.startsWith(IMAGE_OBJECT_PREFIX)
          ? `/api/books/${row.id}/cover`
          : null
      };
    });
    return json({
      books,
      ownBookId: rows.find((row) => row.code === code)?.id ?? null
    });
  }
  const { results } = await db().prepare(`
  SELECT id, rowid AS number, json_extract(final_story, '$.title') AS title,
      visitor_name AS author, genre, code = ? AS own,
      json_extract(final_story, '$.illustration.status') AS image_status,
      json_extract(final_story, '$.illustration.key') AS image_key
    FROM visits WHERE final_story IS NOT NULL
    ORDER BY finished_at DESC, rowid DESC
  `).bind(CODE.test(code) ? code : "").all<Book & { own: number; image_status: string | null; image_key: string | null }>();
  return json({
  books: results.map(({ id, number, title, author, genre, image_status, image_key }) => ({
    id, number, title, author, genre,
    genreId: genreIdsByLabel.get(genre) ?? null,
    coverUrl: image_status === "ready" && image_key?.startsWith(IMAGE_OBJECT_PREFIX)
      ? `/api/books/${id}/cover`
      : null
  })),
    ownBookId: results.find(({ own }) => own === 1)?.id ?? null
  });
}

export async function readGalleryBooks(request: Request) {
  type GalleryRow = Pick<VisitRow, "id" | "code" | "final_story" | "second_chapter" | "visitor_name" | "genre" | "original" | "finished_at"> & {
    created_at?: string;
  };
  let rows: GalleryRow[];
  if (getSupabaseConfig()) {
    rows = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const page = await supabaseRows<GalleryRow>("visits", new URLSearchParams({
        select: "id,code,final_story,second_chapter,visitor_name,genre,original,finished_at,created_at",
        or: "(final_story.not.is.null,second_chapter.not.is.null)",
        order: "id.asc", limit: String(pageSize), offset: String(offset)
      }));
      rows.push(...page);
      if (page.length < pageSize) break;
    }
  } else {
    const result = await db().prepare(`
      SELECT id, code, final_story, second_chapter, visitor_name, genre, original, finished_at
      FROM visits WHERE final_story IS NOT NULL OR second_chapter IS NOT NULL
    `).all<GalleryRow>();
    rows = result.results;
  }
  const books: (Book & { completedAt: number })[] = [];
  for (const row of rows) {
    if (row.final_story) {
      const story = JSON.parse(row.final_story) as SavedFinalStory;
      const original = row.original ? JSON.parse(row.original) as Original | null : null;
      books.push({
        id: row.id, number: 0, title: story.title, author: row.visitor_name, genre: row.genre,
        genreId: storedGenre(original)?.id ?? genreIdsByLabel.get(row.genre) ?? null,
        coverUrl: story.illustration?.status === "ready" && story.illustration.key?.startsWith(IMAGE_OBJECT_PREFIX)
          ? `/api/books/${row.id}/cover` : null,
        completedAt: row.finished_at ?? 0
      });
    }
    if (row.second_chapter) {
      const chapter = JSON.parse(row.second_chapter) as ChapterState;
      if (!isChapterGeneration(chapter)) {
        books.push({
          id: row.id, number: 0, title: chapter.title, author: row.visitor_name, genre: "小説", genreId: null,
          chapter: "second",
          coverUrl: chapter.illustration?.status === "ready" &&
            chapter.illustration.key?.startsWith(`${IMAGE_OBJECT_PREFIX}${row.id}/`)
            ? `/api/books/${row.id}/second-chapter/cover` : null,
          completedAt: chapter.completedAt ?? (row.created_at ? Date.parse(row.created_at) || 0 : 0)
        });
      }
    }
  }
  books.sort((a, b) => b.completedAt - a.completedAt || a.id.localeCompare(b.id) ||
    (a.chapter ?? "").localeCompare(b.chapter ?? ""));
  const code = request.headers.get("X-Visitor-Code") ?? "";
  return json({
    books: books.map((book, index) => ({
      id: book.id, number: books.length - index, title: book.title, author: book.author,
      genre: book.genre, genreId: book.genreId, coverUrl: book.coverUrl,
      ...(book.chapter ? { chapter: book.chapter } : {})
    })),
    ownBookId: rows.find((row) => row.code === code)?.id ?? null
  });
}

export async function readGallerySecondChapter(id: string) {
  const row = await lookupById(id);
  if (!row?.second_chapter) return unknownVisit();
  const chapter = JSON.parse(row.second_chapter) as ChapterState;
  if (isChapterGeneration(chapter)) return unknownVisit();
  return json({ visit: {
    final: { title: chapter.title, body: chapter.sections.join("\n\n"), count: chapter.sections.join("").length, accent: "", videoLines: [] },
    code: row.id, genre: "小説", genreId: null, imageUrl: chapter.illustration?.status === "ready" &&
      chapter.illustration.key?.startsWith(`${IMAGE_OBJECT_PREFIX}${row.id}/`)
      ? `/api/books/${row.id}/second-chapter/cover` : null
  } });
}

export async function readGallerySecondChapterCover(request: Request, id: string) {
  const row = await lookupById(id);
  if (!row?.second_chapter) return unknownVisit();
  const chapter = JSON.parse(row.second_chapter) as ChapterState;
  if (isChapterGeneration(chapter)) return unknownVisit();
  const key = chapter.illustration?.key;
  if (chapter.illustration?.status !== "ready" || !key?.startsWith(`${IMAGE_OBJECT_PREFIX}${row.id}/`)) {
    return problem("表紙はまだ準備できていません。", 404);
  }
  return readIllustrationObject(request, key);
}

async function usedFinalTitles(currentId: string): Promise<string[]> {
  if (getSupabaseConfig()) {
    const rows = await supabaseRows<Pick<VisitRow, "id" | "final_story">>(
      "visits",
      new URLSearchParams({ select: "id,final_story", final_story: "not.is.null" })
    );
    return rows
      .filter((row) => row.id !== currentId)
      .map((row) => JSON.parse(row.final_story!) as Story)
      .map((story) => story.title)
      .filter((title) => typeof title === "string");
  }
  const { results } = await db().prepare(
    "SELECT id, json_extract(final_story, '$.title') AS title FROM visits WHERE final_story IS NOT NULL"
  ).all<{ id: string; title: string }>();
  return results.filter((row) => row.id !== currentId).map((row) => row.title).filter(Boolean);
}

function geminiStoryConfig() {
  return {
    apiKey: env.GEMINI_API_KEY?.trim() ?? "",
    model: env.GEMINI_MODEL?.trim() || "gemini-2.5-flash"
  };
}

async function geminiOpening(original: Original, row: VisitRow, fallback: Story) {
  try {
    const generated = await generateGeminiStory({
      ...geminiStoryConfig(),
      stage: "opening",
      visitorName: row.visitor_name,
      selections: JSON.parse(row.selections),
      opening: original.scene.opening,
      draft: "",
      fallbackTitle: fallback.title
    });
    const text = generated.text.trim();
    const anonymousOpening = row.visitor_name
      ? fallback.body.replaceAll(row.visitor_name, "主人公")
      : fallback.body;
    if (text !== anonymousOpening) return fallback;
    return {
      title: generated.title ?? fallback.title,
      body: fallback.body,
      count: countCharacters(fallback.body),
      accent: "original",
      videoLines: []
    };
  } catch (error) {
    if (error instanceof GeminiStoryError) {
      console.error("gemini_opening_failed", { status: error.status });
    } else {
      console.error("gemini_opening_failed", { status: 500 });
    }
    return fallback;
  }
}

async function geminiEncounter(previous: Story, row: VisitRow, student: Student, encounters: Student[], original: Original) {
  if (!student.source) throw new Error("Legacy student source is missing.");
  const fallback = appendDraft(previous, encounters, student, original.scene.version === 4);
  try {
    const generated = await generateGeminiStory({
      ...geminiStoryConfig(),
      stage: "encounter",
      visitorName: row.visitor_name,
      selections: JSON.parse(row.selections),
      opening: original.scene.opening,
      draft: previous.body,
      student,
      encounters,
      fallbackTitle: previous.title
    });
    const studentName = student.name.replace(/\s/gu, "");
    const motif = student.source.motif;
    const text = generated.text.trim();
    if (!text || text.length > 160 ||
        !text.includes(studentName) || !text.includes(motif)) return fallback;
    const body = previous.body + "\n\n" + text;
    return {
      title: previous.title,
      body,
      count: countCharacters(body),
      accent: ["window", "rain", "sign"].includes(student.source.kind) ? student.source.kind : previous.accent,
      videoLines: []
    };
  } catch (error) {
    if (error instanceof GeminiStoryError) {
      console.error("gemini_encounter_failed", { status: error.status, student: student.code });
    } else {
      console.error("gemini_encounter_failed", { status: 500, student: student.code });
    }
    return fallback;
  }
}

async function geminiFinal(original: Original, row: VisitRow, encounters: Student[], fallback: Story) {
  const history = visibleDrafts(row, original, encounters);
  const opening = history[0]?.story.body ?? firstDraft(original, row.visitor_name).body;
  const current = history.at(-1)?.story ?? JSON.parse(row.current) as Story | null;
  try {
    const generated = await generateGeminiStory({
      ...geminiStoryConfig(),
      stage: "final",
      visitorName: row.visitor_name,
      selections: JSON.parse(row.selections),
      opening,
      draft: current?.body ?? opening,
      encounters,
      fallbackTitle: fallback.title
    });
    const text = generated.text.trim();
    const length = countCharacters(text);
    const paragraphs = text.split("\n\n");
    if (paragraphs.length !== 4 || paragraphs[0] !== opening || length < 140 || length > 300) {
      return fallback;
    }
    return {
      title: generated.title ?? fallback.title,
      body: text,
      count: length,
      accent: fallback.accent,
      videoLines: [paragraphs[0], paragraphs[2], paragraphs[3]]
    };
  } catch (error) {
    if (error instanceof GeminiStoryError) {
      console.error("gemini_final_failed", { status: error.status });
    } else {
      console.error("gemini_final_failed", { status: 500 });
    }
    return fallback;
  }
}

async function geminiNovel(
  original: Original, row: VisitRow, encounters: Student[], draft: Story, fallback: Story
) {
  const history = visibleDrafts(row, original, JSON.parse(row.encounters) as Student[]);
  const opening = history[0]?.story.body ?? firstDraft(original, row.visitor_name).body;
  try {
    const generated = await generateGeminiStory({
      ...geminiStoryConfig(),
      stage: "novel",
      visitorName: row.visitor_name,
      selections: JSON.parse(row.selections),
      opening,
      draft: draft.body,
      encounters,
      fallbackTitle: fallback.title
    });
    const text = generated.text.trim();
    const length = countCharacters(text);
    const paragraphs = text.split("\n\n");
    const selectedName = encounters[0]?.name.replace(/\s/gu, "");
    if (paragraphs.length !== 4 || paragraphs[0] !== opening || length < 140 || length > 200 ||
        !selectedName || !text.includes(selectedName)) {
      return fallback;
    }
    return {
      title: generated.title ?? fallback.title,
      body: text,
      count: countCharacters(text),
      accent: "original",
      videoLines: [paragraphs[0], paragraphs[2], paragraphs[3]]
    };
  } catch (error) {
    if (error instanceof GeminiStoryError) {
      console.error("gemini_novel_failed", { status: error.status });
    } else {
      console.error("gemini_novel_failed", { status: 500 });
    }
    return fallback;
  }
}

async function saveFinalStory(
  row: VisitRow,
  story: Story,
  updates: Partial<Pick<VisitRow, "encounters" | "current" | "drafts">> = {}
) {
  const usedTitles = await usedFinalTitles(row.id);
  const uniqueTitle = uniqueNaturalBookTitle(
    story.title, usedTitles, row.visitor_name, JSON.parse(row.selections), JSON.parse(updates.encounters ?? row.encounters)
  );
  const finalStory = JSON.stringify({ ...story, title: uniqueTitle });
  const finishedAt = Date.now();
  const revision = row.revision + 1;
  const values = {
    encounters: updates.encounters ?? row.encounters,
    current: updates.current ?? row.current,
    drafts: updates.drafts ?? row.drafts,
    final_story: finalStory,
    finished_at: finishedAt,
    revision
  };
  const changed = getSupabaseConfig()
    ? await supabaseUpdate({ id: row.id, revision: row.revision }, values)
    : Boolean((await db().prepare(`
      UPDATE visits SET encounters = ?, current = ?, drafts = ?, final_story = ?, finished_at = ?, revision = ?
      WHERE id = ? AND revision = ?
    `).bind(values.encounters, values.current, values.drafts, values.final_story,
      values.finished_at, values.revision, row.id, row.revision).run()).meta.changes);
  return changed ? { ...row, ...values } : null;
}

async function updateStory(code: string, action: "start" | "encounter" | "finish", studentCode?: string) {
  const student = action === "encounter" ? await findStudent(studentCode) : undefined;
  if (action === "encounter" && !student) {
    return problem("学生IDが見つかりません。ブースにあるコードを確認してください。", 404);
  }
  if (action === "encounter" && !student?.source) {
    return problem("以前の出会いブースは現在の学生IDに対応していません。第二章をご利用ください。", 409);
  }
  const useSupabase = Boolean(getSupabaseConfig());

  // Retry against the latest saved lines if another screen wins a write.
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row) return unknownVisit();
    if (row.final_story) return json({ visit: present(row), result: "finished" });
    const original = JSON.parse(row.original) as Original | null;
    const encounters = JSON.parse(row.encounters) as Student[];
    const revision = row.revision + 1;
    if (action === "start") {
      if (original) return json({ visit: present(row), result: "started" });
      const first = createOriginal(JSON.parse(row.selections), row.visitor_name, row.code);
      const genre = "小説";
      const templateOpening = firstDraft(first, row.visitor_name);
      const initial = await geminiOpening(first, row, templateOpening);
      const story = JSON.stringify(initial);
      const drafts = JSON.stringify([{ number: 1, story: initial }]);
      const source = JSON.stringify(first);
      const changed = useSupabase
        ? await supabaseUpdate({ id: row.id, revision: row.revision }, {
          genre, original: source, current: story, drafts, revision
        })
        : Boolean((await db().prepare(`
          UPDATE visits SET genre = ?, original = ?, current = ?, drafts = ?, revision = ?
          WHERE id = ? AND revision = ?
        `).bind(genre, source, story, drafts, revision, row.id, row.revision).run()).meta.changes);
      if (changed) {
        return json({ visit: present({ ...row, genre, original: source, current: story, drafts, revision }), result: "started" });
      }
      continue;
    }

    if (!original) return problem("先に出会いブースで来場者IDを読み取ってください。", 409);
    if (action === "finish") {
      if (original.scene.version === 5 && encounters.length !== 1) {
        return problem("学生を一人選ぶと、小説が完成します。", 409);
      }
      const templateFinal = compose(original, encounters, {
        final: true, visitorName: row.visitor_name, visitorCode: row.code
      });
      const final = original.scene.version === 5
        ? await geminiNovel(original, row, encounters, visibleDrafts(row, original, encounters).at(-1)!.story, templateFinal)
        : await geminiFinal(original, row, encounters, templateFinal);
      const saved = await saveFinalStory(row, final);
      if (saved) return json({ visit: present(saved), result: "finished" });
    } else if (student) {
      if (encounters.some((entry) => entry.code === student.code)) {
        return json({ visit: present(row), result: "duplicate" });
      }
      const next = [...encounters, student];
      if (original.scene.version === 5) {
        if (encounters.length > 0) return problem("この小説に選べる学生は一人です。", 409);
        const drafts = prepareDrafts(original, next, row.visitor_name);
        const currentStory = drafts.at(-1)!.story;
        const templateFinal = compose(original, next, {
          final: true, visitorName: row.visitor_name, visitorCode: row.code
        });
        const final = await geminiNovel(original, row, next, currentStory, templateFinal);
        const saved = await saveFinalStory(row, final, {
          encounters: JSON.stringify(next),
          current: JSON.stringify(currentStory),
          drafts: JSON.stringify(drafts)
        });
        if (saved) return json({ visit: present(saved), result: "finished" });
        continue;
      }
      const history = visibleDrafts(row, original, encounters);
      const previous = history.at(-1)!.story;
      const story = await geminiEncounter(previous, row, student, encounters, original);
      const drafts = JSON.stringify([...history, { number: next.length + 1, story }]);
      const current = JSON.stringify(story);
      const visited = JSON.stringify(next);
      const changed = useSupabase
        ? await supabaseUpdate({ id: row.id, revision: row.revision }, {
          encounters: visited, current, drafts, revision
        })
        : Boolean((await db().prepare(`
          UPDATE visits SET encounters = ?, current = ?, drafts = ?, revision = ?
          WHERE id = ? AND revision = ?
        `).bind(visited, current, drafts, revision, row.id, row.revision).run()).meta.changes);
      if (changed) {
        return json({ visit: present({ ...row, encounters: visited, current, drafts, revision }), result: "encounter" });
      }
    }
  }
  return problem("ほかの画面で物語を更新しています。もう一度お試しください。", 409);
}

function videoScenes(row: VisitRow) {
  const story = JSON.parse(row.final_story!) as Story;
  const source = JSON.parse(row.original) as Original | null;
  const clips = story.videoLines.slice(0, 3);
  if (source?.scene?.plot?.opening) clips[0] = source.scene.plot.opening.replaceAll("{name}", "主人公");
  return clips.map((line) => line.replaceAll(row.visitor_name || "来場者", "主人公"));
}

export async function changeVisit(request: Request, code: string) {
  const input = await request.json().catch(() => null) as { action?: string; studentCode?: string } | null;
  if (input?.action === "start" || input?.action === "encounter" || input?.action === "finish") {
    return updateStory(code, input.action, input.studentCode);
  }
  if (input?.action === "generate-image") return generateIllustration(code);
  return problem("操作を確認できません。", 400);
}

function illustrationPrompt(row: VisitRow, story: Story) {
  return buildIllustrationPrompt({
    body: story.body,
    selections: JSON.parse(row.selections) as Record<string, string>,
    visitorName: row.visitor_name,
    studentNames: (JSON.parse(row.encounters) as Student[]).map((student) => student.name),
    sceneLines: videoScenes(row)
  });
}

async function writeFinalStory(row: VisitRow, story: SavedFinalStory) {
  const finalStory = JSON.stringify(story);
  const revision = row.revision + 1;
  if (getSupabaseConfig()) {
    return supabaseUpdate({ id: row.id, revision: row.revision }, { final_story: finalStory, revision });
  }
  return Boolean((await db().prepare(`
    UPDATE visits SET final_story = ?, revision = ? WHERE id = ? AND revision = ?
  `).bind(finalStory, revision, row.id, row.revision).run()).meta.changes);
}

async function updateIllustration(code: string, job: string, updates: Partial<Illustration>) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row?.final_story) return false;
    const saved = JSON.parse(row.final_story) as SavedFinalStory;
    if (saved.illustration?.job !== job) return false;
    const next = {
      ...saved,
      illustration: { ...saved.illustration, ...updates, job }
    };
    if (await writeFinalStory(row, next)) return true;
  }
  return false;
}

async function saveIllustration(key: string, bytes: Uint8Array) {
  const config = getSupabaseConfig();
  if (config) {
    const response = await fetchSupabase(config.url, config.key,
      `/storage/v1/object/${IMAGE_STORAGE_BUCKET}/${encodeStoragePath(key)}`, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg", "x-upsert": "true" },
        body: bytes
      });
    if (!response.ok) {
      console.error("supabase_image_upload_failed", { status: response.status });
      throw new Error("Could not save the image to Supabase Storage.");
    }
    return;
  }
  await bucket().put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
}

function imageFailure(error: unknown) {
  if (error instanceof CloudflareImageError) {
    console.error("cloudflare_image_generation_failed", { status: error.status });
    if (error.status === 429) {
      return {
        status: 429,
        message: "Cloudflareの日次利用枠に達しました。無料枠は毎日UTC 0時に更新されます。",
        retryable: true
      };
    }
    if (error.status === 401 || error.status === 403) {
      return { status: 502, message: "Cloudflare APIトークンの権限を確認してください。", retryable: true };
    }
    return {
      status: 502,
      message: "Cloudflareで画像を生成できませんでした。時間をおいて再試行してください。",
      retryable: error.status !== 502
    };
  }
  console.error("cloudflare_image_generation_failed", {
    error: error instanceof Error ? error.name : "UnknownError"
  });
  return {
    status: 502,
    message: "Cloudflareから生成結果を確認できませんでした。重複課金を避けるため再試行を停止しました。",
    retryable: false
  };
}

async function generateIllustration(code: string) {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken) return problem("Cloudflare Workers AIの設定が必要です。", 503);
  let reservation: { row: VisitRow; story: Story; job: string } | null = null;

  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row) return unknownVisit();
    if (!row.final_story) return problem("物語を仕上げてから挿絵をつくってください。", 409);
    const saved = JSON.parse(row.final_story) as SavedFinalStory;
    const status = imageStatus(row, saved.illustration);
    if (status === "ready" || status === "rendering") return json({ visit: present(row) });
    if (status === "unavailable") return problem("Cloudflare Workers AIと画像ストレージの設定が必要です。", 503);
    if (status === "failed" && saved.illustration?.retryable === false) {
      return problem(saved.illustration.message ??
        "生成結果を確認できなかったため、重複課金を避けて再試行を停止しました。", 409);
    }

    const job = crypto.randomUUID();
    const next: SavedFinalStory = {
      ...saved,
      illustration: { status: "rendering", job, started: Date.now() }
    };
    if (await writeFinalStory(row, next)) {
      reservation = {
        row: { ...row, final_story: JSON.stringify(next), revision: row.revision + 1 },
        story: {
          title: saved.title, body: saved.body, count: saved.count,
          accent: saved.accent, videoLines: saved.videoLines
        },
        job
      };
      break;
    }
  }
  if (!reservation) return problem("ほかの画面で小説を更新しています。もう一度お試しください。", 409);

  let bytes: Uint8Array;
  try {
    bytes = await generateNovelImage(accountId, apiToken,
      illustrationPrompt(reservation.row, reservation.story));
  } catch (error) {
    const failure = imageFailure(error);
    await updateIllustration(code, reservation.job, {
      status: "failed", message: failure.message, retryable: failure.retryable
    });
    return problem(failure.message, failure.status);
  }

  const key = `${IMAGE_OBJECT_PREFIX}${reservation.row.id}/${reservation.job}.jpg`;
  try {
    await saveIllustration(key, bytes);
  } catch (error) {
    console.error("story_image_store_failed", {
      error: error instanceof Error ? error.name : "UnknownError"
    });
    const message = "画像は生成されましたが保存できませんでした。再試行すると、もう一度利用料金が発生する場合があります。";
    await updateIllustration(code, reservation.job, { status: "failed", message, retryable: false });
    return problem(message, 502);
  }

  const stored = await updateIllustration(code, reservation.job, {
    status: "ready", key, message: undefined, retryable: false
  });
  if (!stored) {
    console.error("story_image_state_save_failed");
    return problem("画像は生成されましたが、小説への保存を確認できませんでした。管理者にお問い合わせください。", 503);
  }
  return readVisit(code);
}

export async function readIllustration(request: Request, code: string) {
  const row = await lookup(code);
  return readIllustrationForRow(request, row);
}

export async function readBookCover(request: Request, id: string) {
  const row = await lookupById(id);
  return readIllustrationForRow(request, row);
}

export async function readBookEdition(id: string) {
  const row = await lookupById(id);
  if (!row?.final_story) return unknownVisit();
  // Opening a saved edition only reads its saved media; it never polls a provider.
  const refreshed = row;
  const visit = present(refreshed);
  const saved = JSON.parse(refreshed.final_story!) as SavedFinalStory;
  const hasCover = saved.illustration?.status === "ready" &&
    saved.illustration.key?.startsWith(IMAGE_OBJECT_PREFIX);
  return json({
    visit: {
      final: visit.final,
      code: refreshed.id,
      genre: visit.genre,
      genreId: visit.genreId,
      imageUrl: hasCover ? `/api/books/${refreshed.id}/cover` : null,
    }
  });
}

async function readIllustrationForRow(request: Request, row: VisitRow | null) {
  if (!row?.final_story) return problem("挿絵はまだ準備できていません。", 404);
  const saved = JSON.parse(row.final_story) as SavedFinalStory;
  const key = saved.illustration?.key;
  if (saved.illustration?.status !== "ready" || !key?.startsWith(IMAGE_OBJECT_PREFIX)) {
    return problem("挿絵はまだ準備できていません。", 404);
  }
  return readIllustrationObject(request, key);
}

async function readIllustrationObject(request: Request, key: string) {
  const config = getSupabaseConfig();
  if (config) {
    const response = await fetchSupabase(config.url, config.key,
      `/storage/v1/object/authenticated/${IMAGE_STORAGE_BUCKET}/${encodeStoragePath(key)}`, {
        method: request.method === "HEAD" ? "HEAD" : "GET"
      });
    if (!response.ok) {
      console.error("supabase_image_read_failed", { status: response.status });
      return problem(response.status === 404 ? "挿絵を開けませんでした。" : "画像ストレージに接続できませんでした。",
        response.status === 404 ? 404 : 502);
    }

    const headers = new Headers(response.headers);
    headers.set("Content-Type", "image/jpeg");
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(response.body, { status: response.status, headers });
  }

  const meta = await bucket().head(key);
  if (!meta) return problem("挿絵を開けませんでした。", 404);
  const object = request.method === "HEAD" ? null : await bucket().get(key);
  if (!object && request.method !== "HEAD") return problem("挿絵を開けませんでした。", 404);
  return new Response(object?.body ?? null, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(meta.size),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export async function readSecondChapterImage(request: Request, code: string) {
  const row = await lookup(code);
  if (!row?.second_chapter) return unknownVisit();
  const chapter = JSON.parse(row.second_chapter) as SecondChapter;
  const key = chapter.illustration?.key;
  if (chapter.illustration?.status !== "ready" || !key?.startsWith(`${IMAGE_OBJECT_PREFIX}${row.id}/`)) {
    return problem("表紙はまだ準備できていません。", 404);
  }
  return readIllustrationObject(request, key);
}

async function updateChapterIllustration(code: string, job: string, updates: Partial<Illustration>) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row?.second_chapter) return false;
    const chapter = JSON.parse(row.second_chapter) as SecondChapter;
    if (chapter.illustration?.job !== job) return false;
    if (await writeSecondChapter(row, {
      ...chapter, illustration: { ...chapter.illustration, ...updates, job }
    })) return true;
  }
  return false;
}

export async function generateSecondChapterImage(code: string) {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken || (!getSupabaseConfig() && !env.BUCKET)) {
    return problem("Cloudflare Workers AIと画像ストレージの設定が必要です。", 503);
  }
  let reservation: { row: VisitRow; chapter: SecondChapter; job: string } | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await lookup(code);
    if (!row?.second_chapter) return problem("先に小説を完成させてください。", 409);
    const chapter = JSON.parse(row.second_chapter) as ChapterState;
    if (isChapterGeneration(chapter)) return problem("先に小説の生成が完了するまでお待ちください。", 409);
    const state = await presentChapter(row, chapter);
    if (state.imageStatus === "ready" || state.imageStatus === "rendering") return json({ chapter: state });
    if (!state.imageRetryable) return problem(state.imageMessage ?? "再試行できません。", 409);
    const job = crypto.randomUUID();
    if (await writeSecondChapter(row, { ...chapter, illustration: { status: "rendering", job, started: Date.now() } })) {
      reservation = { row, chapter, job };
      break;
    }
  }
  if (!reservation) return problem("ほかの画面で更新中です。もう一度お試しください。", 409);
  const { row, chapter, job } = reservation;
  let bytes: Uint8Array;
  try {
    bytes = await generateNovelImage(accountId, apiToken, buildIllustrationPrompt({
      body: chapter.sections.join("\n\n"), selections: JSON.parse(row.selections),
      visitorName: row.visitor_name, studentNames: [chapter.studentName], sceneLines: chapter.sections
    }));
  } catch (error) {
    const failure = imageFailure(error);
    if (!await updateChapterIllustration(code, job, { status: "failed", message: failure.message, retryable: failure.retryable })) {
      console.error("second_chapter_image_state_save_failed");
    }
    return problem(failure.message, failure.status);
  }
  const key = `${IMAGE_OBJECT_PREFIX}${row.id}/${job}.jpg`;
  try {
    await saveIllustration(key, bytes);
  } catch (error) {
    console.error("second_chapter_image_store_failed", { error: error instanceof Error ? error.name : "UnknownError" });
    const message = "画像は生成されましたが保存できませんでした。管理者にお問い合わせください。";
    await updateChapterIllustration(code, job, { status: "failed", message, retryable: false });
    return problem(message, 502);
  }
  if (!await updateChapterIllustration(code, job, { status: "ready", key, message: undefined, retryable: false })) {
    console.error("second_chapter_image_state_save_failed");
    return problem("画像の保存を確認できませんでした。管理者にお問い合わせください。", 503);
  }
  const latest = await lookup(code);
  if (!latest?.second_chapter) return problem("小説の読み込みに失敗しました。", 503);
  return json({ chapter: await presentChapter(latest, JSON.parse(latest.second_chapter) as SecondChapter) });
}
