import { env } from "cloudflare:workers";
import { getVideoResult, submitVideo, VideoProviderError } from "./agnes-video";
import type { VideoFailure } from "./agnes-video";
import { CloudflareImageError, generateNovelImage } from "./cloudflare-image.mjs";
import { buildIllustrationPrompt } from "./illustration-prompt.mjs";
import { genreBackgroundUrls } from "./genre-background.mjs";
import { uniqueNaturalBookTitle } from "./book-title.mjs";
import { GeminiStoryError, generateGeminiStory } from "./gemini-story.mjs";
import { buildVisitorVideoData, buildVisitorVideoSections } from "./story-video.mjs";
import { getSupabaseConfig } from "./supabase";
import { SupabaseRequestError, encodeStoragePath, fetchSupabase, supabaseJson } from "./supabase-rest.mjs";
import {
  appendDraft, compose, countCharacters, createOriginal, firstDraft, prepareDrafts
} from "./story.mjs";
import { genres, legacyGenreIds, students, validSelections } from "./story-data.mjs";
import type { Book, Draft, Original, Student, Story, Visit } from "./visit-types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE = /^[A-HJ-NP-Z2-9]{10}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIDEO_OBJECT_PREFIX = "ai-videos/";
const VIDEO_STORAGE_BUCKET = "novel-videos";
const REMOTION_VIDEO_PREFIX = "remotion-videos/";
const IMAGE_OBJECT_PREFIX = "ai-images/";
const IMAGE_STORAGE_BUCKET = "novel-images";
const VIDEO_JOB_PREFIX = "agnes:";
const VIDEO_RESERVATION_PREFIX = "agnes:submitting:";
const VIDEO_FAILED = "agnes:failed";
const VIDEO_FAILURE_MESSAGES: Record<VideoFailure, string> = {
  key: "AgnesがAPIキーを認証できませんでした。国際版の「API Keys」で発行したキーを確認してください。",
  access: "Agnesがこのアカウントの動画生成を許可しませんでした。無料枠の利用条件を確認してください。",
  credits: "Agnesで無料枠を利用できるか確認してください。",
  capacity: "Agnesの無料動画枠が混み合っています。少し時間をおいてお試しください。",
  limit: "Agnesの利用制限で動画の依頼が止まっています。",
  gateway_limit: "Agnes側の接続制限で、サイトからの動画依頼を受け付けられません。",
  quota: "Agnesの動画利用枠が上限に達しました。",
  request: "Agnesが動画の依頼内容を受け付けませんでした。",
  connection: "Agnesと通信できませんでした。時間をおいてお試しください。",
  timeout: "Agnesから受付の確認が届きませんでした。時間をおいてお試しください。",
  result: "Agnesから動画を受け取れませんでした。"
};
const VIDEO_LEASE_MS = 45_000;
const VIDEO_POLL_MS = 8_000;
const MAX_VIDEO_BYTES = 24 * 1024 * 1024;
const IMAGE_LEASE_MS = 120_000;
const REMOTION_LEASE_MS = 5 * 60_000;
const REMOTION_MAX_ATTEMPTS = 3;
const REMOTION_WORKER_FAILURE = "保存用の動画を準備できませんでした。プレビューをご覧いただくか、もう一度お試しください。";

type Illustration = {
  status: "rendering" | "ready" | "failed";
  job?: string;
  started?: number;
  key?: string;
  message?: string;
  retryable?: boolean;
};
type RemotionVideoState = {
  status: "pending" | "rendering" | "completed" | "failed" | "ready";
  jobId?: string;
  leaseId?: string;
  leaseUntil?: number;
  startedAt?: number;
  updatedAt?: number;
  retryAt?: number;
  attempt?: number;
  key?: string;
  message?: string;
};
type SavedFinalStory = Story & {
  illustration?: Illustration;
  remotionVideo?: RemotionVideoState;
};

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
  video_status: Exclude<Visit["videoStatus"], "unavailable">;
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
  if (!env.BUCKET) throw new Error("The video storage is unavailable.");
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

function remotionVideoKey(visitId: string, jobId?: string) {
  return `${REMOTION_VIDEO_PREFIX}${visitId}/${jobId ?? "story"}.mp4`;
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

function videoStatus(row: VisitRow): Visit["videoStatus"] {
  if (!row.final_story) return "idle";
  if (row.video_status === "ready" && row.video_key?.startsWith(VIDEO_OBJECT_PREFIX)) return "ready";
  if (!env.AGNES_API_KEY?.trim() || (!getSupabaseConfig() && !env.BUCKET)) return "unavailable";
  if (row.video_job === VIDEO_FAILED || row.video_job?.startsWith(VIDEO_FAILED + ":")) return "failed";
  if (row.video_status !== "rendering" || !row.video_job?.startsWith(VIDEO_JOB_PREFIX)) return "pending";
  if (row.video_job.startsWith(VIDEO_RESERVATION_PREFIX) && (row.video_started ?? 0) <= Date.now()) return "failed";
  return "rendering";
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
    : students.map((student) => ({ data: student }));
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
  if (!config) return students.find((student) => student.code === code);
  const rows = await supabaseRows<{ data: Student }>("students",
    new URLSearchParams({ select: "data", code: `eq.${code}`, limit: "1" }));
  return rows[0]?.data;
}

function visibleDrafts(row: VisitRow, original: Original | null, encounters: Student[]): Draft[] {
  const drafts = JSON.parse(row.drafts) as Draft[];
  if (!original || row.final_story || (original.scene.version === 3 && drafts.length === encounters.length + 1)) {
    return drafts;
  }
  return prepareDrafts(original, encounters, row.visitor_name);
}

function present(row: VisitRow): Visit {
  const source = JSON.parse(row.original) as Original | null;
  const encounters = JSON.parse(row.encounters) as Student[];
  const drafts = visibleDrafts(row, source, encounters);
  // A started visit exposes only the lines revealed to the reader so far.
  const initial = drafts[0]?.story ?? (source && firstDraft(source, row.visitor_name));
  const { title, body, count, accent, videoLines } = initial ?? {};
  const original = initial ? { title, body, count, accent, videoLines } as Story : null;
  const status = videoStatus(row);
  const failure = row.video_job?.slice(VIDEO_FAILED.length + 1);
  const savedFinal = row.final_story ? JSON.parse(row.final_story) as SavedFinalStory : null;
  const illustration = savedFinal?.illustration;
  const illustratedStatus = imageStatus(row, illustration);
  const remotionVideo = savedFinal?.remotionVideo;
  const remotionVideoStatus: Visit["remotionVideoStatus"] = !savedFinal ? "idle"
    : !getSupabaseConfig() && !env.BUCKET ? "unavailable"
    : remotionVideo?.status === "ready" || remotionVideo?.status === "completed" ? "completed"
      : remotionVideo?.status === "rendering" && (remotionVideo.leaseUntil ?? 0) <= Date.now()
        ? (remotionVideo.attempt ?? 1) < REMOTION_MAX_ATTEMPTS ? "pending" : "failed"
        : remotionVideo?.status === "rendering" ? "rendering"
          : remotionVideo?.status === "pending" ? "pending"
            : remotionVideo?.status === "failed" ? "failed" : "idle";
  const remotionVideoKeyIsOwned = typeof remotionVideo?.key === "string" &&
    remotionVideo.key.startsWith(`${REMOTION_VIDEO_PREFIX}${row.id}/`);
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
    genreId: source?.scene?.genre?.id ?? genreIdsByLabel.get(row.genre) ?? null,
    genreDescription: source?.scene?.genre?.description || "",
    original,
    drafts,
    encounters,
    story: drafts.at(-1)?.story ?? JSON.parse(row.current) as Story | null,
    final,
    videoStatus: status,
    videoMessage: status === "failed" && failure && Object.hasOwn(VIDEO_FAILURE_MESSAGES, failure)
      ? VIDEO_FAILURE_MESSAGES[failure as VideoFailure] : null,
    videoRetryAt: status === "failed" && row.video_job?.startsWith(VIDEO_FAILED + ":") ? row.video_started : null,
    videoUrl: status === "ready" ? `/api/visits/${row.code}/video` : null,
    remotionVideoStatus,
    remotionVideoMessage: remotionVideoStatus === "failed"
      ? remotionVideo?.message ?? REMOTION_WORKER_FAILURE : null,
    remotionVideoAttempt: remotionVideo?.attempt ?? 0,
    remotionVideoUrl: remotionVideoStatus === "completed" && remotionVideoKeyIsOwned
      ? `/api/visits/${row.code}/remotion-video` : null,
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
  return row ? json({ visit: present(await refreshVideo(row)) }) : unknownVisit();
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
      const genreId = original?.scene?.genre?.id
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
      genre: original.scene.genre.label,
      visitorName: row.visitor_name,
      selections: JSON.parse(row.selections),
      opening: original.scene.opening,
      draft: "",
      fallbackTitle: fallback.title
    });
    const text = generated.text.trim();
    if (!text || [...text].length > 120 || !/[。！？]$/u.test(text)) return fallback;
    return {
      title: generated.title ?? fallback.title,
      body: text,
      count: countCharacters(text),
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
  const fallback = appendDraft(previous, encounters, student);
  try {
    const generated = await generateGeminiStory({
      ...geminiStoryConfig(),
      stage: "encounter",
      genre: original.scene.genre.label,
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
      genre: original.scene.genre.label,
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

async function updateStory(code: string, action: "start" | "encounter" | "finish", studentCode?: string) {
  const student = action === "encounter" ? await findStudent(studentCode) : undefined;
  if (action === "encounter" && !student) {
    return problem("学生IDが見つかりません。ブースにあるコードを確認してください。", 404);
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
      const genre = first.scene.genre.label;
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
      const templateFinal = compose(original, encounters, {
        final: true, visitorName: row.visitor_name, visitorCode: row.code
      });
      const final = await geminiFinal(original, row, encounters, templateFinal);
      const usedTitles = await usedFinalTitles(row.id);
      const uniqueTitle = uniqueNaturalBookTitle(
        final.title, usedTitles, row.visitor_name, JSON.parse(row.selections), encounters
      );
      const now = Date.now();
      const remotionVideo = getSupabaseConfig() || env.BUCKET
        ? { status: "pending" as const, jobId: crypto.randomUUID(), attempt: 1, updatedAt: now }
        : undefined;
      const finalStory = JSON.stringify({
        ...final,
        title: uniqueTitle,
        ...(remotionVideo ? { remotionVideo } : {})
      });
      const changed = useSupabase
        ? await supabaseUpdate({ id: row.id, revision: row.revision }, {
          final_story: finalStory, finished_at: now, video_status: "pending", revision
        })
        : Boolean((await db().prepare(`
          UPDATE visits SET final_story = ?, finished_at = ?, video_status = 'pending', revision = ?
          WHERE id = ? AND revision = ?
        `).bind(finalStory, now, revision, row.id, row.revision).run()).meta.changes);
      if (changed) {
        return json({ visit: present({ ...row, final_story: finalStory, finished_at: now, video_status: "pending", revision }), result: "finished" });
      }
    } else if (student) {
      if (encounters.some((entry) => entry.code === student.code)) {
        return json({ visit: present(row), result: "duplicate" });
      }
      const next = [...encounters, student];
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

async function markVideoFailed(row: VisitRow, job: string, reason: VideoFailure = "result", retryAt: number | null = null) {
  if (getSupabaseConfig()) {
    await supabaseUpdate(
      { id: row.id, video_status: "rendering", video_job: job },
      {
        video_status: "failed",
        video_job: `${VIDEO_FAILED}:${reason}`,
        video_started: retryAt,
        revision: row.revision + (job.startsWith(VIDEO_RESERVATION_PREFIX) ? 2 : 1)
      }
    );
    return;
  }
  await db().prepare(`
    UPDATE visits SET video_status = 'failed', video_job = ?, video_started = ?, revision = revision + 1
    WHERE id = ? AND video_status = 'rendering' AND video_job = ?
  `).bind(`${VIDEO_FAILED}:${reason}`, retryAt, row.id, job).run();
}

function videoProblem(message: string, status: number, retryAt: number | null) {
  const response = problem(message, status);
  if (retryAt) response.headers.set("Retry-After", String(Math.max(1, Math.ceil((retryAt - Date.now()) / 1000))));
  return response;
}

async function generateVideo(code: string) {
  const row = await lookup(code);
  if (!row) return unknownVisit();
  if (!row.final_story) return problem("物語を仕上げてから動画をつくってください。", 409);
  const apiKey = env.AGNES_API_KEY?.trim();
  const status = videoStatus(row);
  if (!apiKey || status === "unavailable") return problem("AI動画の設定が必要です。", 503);
  if (status !== "pending" && status !== "failed") return json({ visit: present(row) });
  if (row.video_job?.startsWith(VIDEO_FAILED + ":") && row.video_started && row.video_started > Date.now()) {
    return videoProblem("Agnesが指定した待ち時間が終わると、再試行できます。", 429, row.video_started);
  }

  // Reserve before contacting the provider so the booth and phone share one request.
  const reservation = VIDEO_RESERVATION_PREFIX + crypto.randomUUID();
  const reservedAt = Date.now() + VIDEO_LEASE_MS;
  const claimed = getSupabaseConfig()
    ? await supabaseUpdate({ id: row.id, revision: row.revision }, {
      video_status: "rendering", video_job: reservation, video_started: reservedAt, revision: row.revision + 1
    })
    : Boolean((await db().prepare(`
      UPDATE visits SET video_status = 'rendering', video_job = ?, video_started = ?, revision = revision + 1
      WHERE id = ? AND revision = ?
    `).bind(reservation, reservedAt, row.id, row.revision).run()).meta.changes);
  if (!claimed) return readVisit(code);

  let id: string;
  try {
    id = await submitVideo(apiKey, row.genre, videoScenes(row));
  } catch (error) {
    const reason = error instanceof VideoProviderError ? error.reason : "result";
    const status = error instanceof VideoProviderError ? error.status : null;
    const retryAt = error instanceof VideoProviderError ? error.retryAt : null;
    console.error("agnes_video_submit_failed", { status, reason, retryAt });
    await markVideoFailed(row, reservation, reason, retryAt);
    return videoProblem(VIDEO_FAILURE_MESSAGES[reason],
      reason === "credits" ? 402 : status === 429 || reason === "limit" ? 429 : reason === "capacity" ? 503 : 502,
      retryAt);
  }
  if (getSupabaseConfig()) {
    await supabaseUpdate({ id: row.id, video_job: reservation }, {
      video_job: VIDEO_JOB_PREFIX + id, video_started: Date.now() + VIDEO_POLL_MS,
      revision: row.revision + 2
    });
  } else {
    await db().prepare(`
      UPDATE visits SET video_job = ?, video_started = ?, revision = revision + 1
      WHERE id = ? AND video_job = ?
    `).bind(VIDEO_JOB_PREFIX + id, Date.now() + VIDEO_POLL_MS, row.id, reservation).run();
  }
  return readVisit(code);
}

export async function changeVisit(request: Request, code: string) {
  const input = await request.json().catch(() => null) as { action?: string; studentCode?: string } | null;
  if (input?.action === "start" || input?.action === "encounter" || input?.action === "finish") {
    return updateStory(code, input.action, input.studentCode);
  }
  if (input?.action === "generate-video") return generateVideo(code);
  if (input?.action === "generate-image") return generateIllustration(code);
  return problem("操作を確認できません。", 400);
}

function illustrationPrompt(row: VisitRow, story: Story) {
  return buildIllustrationPrompt({
    genre: row.genre,
    title: story.title,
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

async function readVideoBytes(response: Response) {
  if (Number(response.headers.get("Content-Length")) > MAX_VIDEO_BYTES) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_VIDEO_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function storeVideo(row: VisitRow, job: string, url: string) {
  const source = new URL(url);
  if (source.protocol !== "https:" || source.username || source.password) throw new Error("Invalid media URL");
  const response = await fetch(source, { redirect: "error", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error("Could not load the video output");
  const bytes = await readVideoBytes(response);
  if (!bytes || bytes.length < 16 || String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp") {
    await markVideoFailed(row, job);
    return;
  }
  const key = `${VIDEO_OBJECT_PREFIX}${row.id}/${encodeURIComponent(job)}.mp4`;
  const config = getSupabaseConfig();
  if (config) {
    const response = await fetchSupabase(config.url, config.key,
      `/storage/v1/object/${VIDEO_STORAGE_BUCKET}/${encodeStoragePath(key)}`, {
        method: "POST",
        headers: { "Content-Type": "video/mp4", "x-upsert": "true" },
        body: bytes
      });
    if (!response.ok) {
      console.error("supabase_video_upload_failed", { status: response.status });
      throw new Error(`Could not save video to Supabase Storage (HTTP ${response.status}).`);
    }
    await supabaseUpdate({ id: row.id, video_status: "rendering", video_job: job }, {
      video_status: "ready", video_key: key, video_type: "video/mp4",
      video_job: null, video_started: null, revision: row.revision + 1
    });
  } else {
    await bucket().put(key, bytes, { httpMetadata: { contentType: "video/mp4" } });
    await db().prepare(`
      UPDATE visits SET video_status = 'ready', video_key = ?, video_type = 'video/mp4', video_job = NULL,
        video_started = NULL, revision = revision + 1
      WHERE id = ? AND video_status = 'rendering' AND video_job = ?
    `).bind(key, row.id, job).run();
  }
}

async function refreshVideo(row: VisitRow) {
  const apiKey = env.AGNES_API_KEY?.trim();
  const job = row.video_job;
  const now = Date.now();
  if (!apiKey || videoStatus(row) !== "rendering" || !job || job.startsWith(VIDEO_RESERVATION_PREFIX) ||
      now < (row.video_started ?? 0)) return row;
  // One screen polls while other readers continue to receive the saved novel.
  const lease = now + VIDEO_LEASE_MS;
  const claimed = getSupabaseConfig()
    ? await supabaseUpdate({
      id: row.id, video_status: "rendering", video_job: job, video_started: row.video_started
    }, { video_started: lease })
    : Boolean((await db().prepare(`
      UPDATE visits SET video_started = ?
      WHERE id = ? AND video_status = 'rendering' AND video_job = ? AND video_started IS ?
    `).bind(lease, row.id, job, row.video_started).run()).meta.changes);
  if (!claimed) return row;

  try {
    const result = await getVideoResult(apiKey, job.slice(VIDEO_JOB_PREFIX.length));
    if (result.status === "failed") await markVideoFailed(row, job);
    if (result.status === "ready") await storeVideo(row, job, result.url);
  } catch (error) {
    if (error instanceof VideoProviderError && [400, 401, 403, 404, 410].includes(error.status)) {
      await markVideoFailed(row, job, error.reason);
    }
    // Keep the provider ID after a connection error. The next check can resume the same job.
  } finally {
    if (getSupabaseConfig()) {
      await supabaseUpdate({ id: row.id, video_job: job, video_started: lease }, {
        video_started: Date.now() + VIDEO_POLL_MS
      });
    } else {
      await db().prepare(`
        UPDATE visits SET video_started = ? WHERE id = ? AND video_job = ? AND video_started = ?
      `).bind(Date.now() + VIDEO_POLL_MS, row.id, job, lease).run();
    }
  }
  return (await lookup(row.code)) ?? row;
}

function byteRange(header: string, size: number) {
  const match = header.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const suffix = Math.min(Number(match[2]), size);
    return suffix > 0 ? { offset: size - suffix, length: suffix } : null;
  }
  const offset = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return offset < size && end >= offset ? { offset, length: end - offset + 1 } : null;
}

async function readPrivateVideoObject(request: Request, key: string, contentType: string, filename: string) {
  const config = getSupabaseConfig();
  if (config) {
    const url = `/storage/v1/object/authenticated/${VIDEO_STORAGE_BUCKET}/${encodeStoragePath(key)}`;
    const headers = new Headers();
    const rangeHeader = request.headers.get("Range");
    if (rangeHeader) headers.set("Range", rangeHeader);
    const response = await fetchSupabase(config.url, config.key, url, {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      headers
    });
    if (!response.ok) {
      console.error("supabase_video_read_failed", { status: response.status });
      return problem(response.status === 404 ? "動画を開けませんでした。" : "動画ストレージに接続できませんでした。",
        response.status === 404 ? 404 : 502);
    }
    const responseHeaders = new Headers(response.headers);
    responseHeaders.set("Cache-Control", "private, no-store");
    responseHeaders.set("X-Content-Type-Options", "nosniff");
    if (new URL(request.url).searchParams.has("download")) {
      responseHeaders.set("Content-Disposition", `attachment; filename="${filename}"`);
    }
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  }
  const meta = await bucket().head(key);
  if (!meta) return problem("動画を開けませんでした。", 404);
  const rangeHeader = request.headers.get("Range");
  const range = rangeHeader ? byteRange(rangeHeader, meta.size) : null;
  if (rangeHeader && !range) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${meta.size}` } });
  }
  const object = request.method === "HEAD" ? null
    : await bucket().get(key, range ? { range } : undefined);
  if (!object && request.method !== "HEAD") return problem("動画を開けませんでした。", 404);
  const headers = new Headers({
    "Content-Type": contentType,
    "Content-Length": String(range?.length ?? meta.size),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff"
  });
  if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${meta.size}`);
  if (new URL(request.url).searchParams.has("download")) {
    headers.set("Content-Disposition", `attachment; filename="${filename}"`);
  }
  return new Response(object?.body ?? null, { status: range ? 206 : 200, headers });
}

export async function readVideo(request: Request, code: string) {
  const row = await lookup(code);
  if (!row?.video_key || !row.video_type) return problem("動画はまだ準備中です。", 404);
  const extension = row.video_type === "video/mp4" ? "mp4" : "webm";
  return readPrivateVideoObject(request, row.video_key, row.video_type, `monogatari-${code}.${extension}`);
}

export async function readRemotionVideo(request: Request, code: string) {
  const row = await lookup(code);
  return readRemotionVideoForRow(request, row);
}

export async function readBookRemotionVideo(request: Request, id: string) {
  const row = await lookupById(id);
  return readRemotionVideoForRow(request, row);
}

async function readRemotionVideoForRow(request: Request, row: VisitRow | null) {
  if (!row?.final_story) return problem("Remotion動画はまだ準備できていません。", 404);
  const saved = JSON.parse(row.final_story) as SavedFinalStory;
  const key = saved.remotionVideo?.key;
  if ((saved.remotionVideo?.status !== "completed" && saved.remotionVideo?.status !== "ready") ||
      typeof key !== "string" || !key.startsWith(`${REMOTION_VIDEO_PREFIX}${row.id}/`)) {
    return problem("Remotion動画はまだ準備できていません。", 404);
  }
  return readPrivateVideoObject(request, key, "video/mp4", `remotion-${row.id}.mp4`);
}

export async function readRemotionStatus(code: string) {
  const row = await lookup(code);
  if (!row) return unknownVisit();
  const visit = present(row);
  return json({
    status: visit.remotionVideoStatus,
    message: visit.remotionVideoMessage,
    attempt: visit.remotionVideoAttempt,
    videoUrl: visit.remotionVideoUrl,
  });
}

export async function requestRemotionVideo(request: Request, code: string) {
  const input = await request.json().catch(() => null) as { retry?: boolean } | null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await lookup(code);
    if (!row) return unknownVisit();
    if (!row.final_story) return problem("物語を仕上げてからRemotion動画を生成してください。", 409);
    if (!getSupabaseConfig() && !env.BUCKET) return problem("動画ストレージの設定が必要です。", 503);

    const saved = JSON.parse(row.final_story) as SavedFinalStory;
    const previous = saved.remotionVideo;
    const now = Date.now();
    const expired = previous?.status === "rendering" && (previous.leaseUntil ?? 0) <= now;
    if (previous?.status === "ready" ||
        (previous?.status === "completed" && previous.key?.startsWith(`${REMOTION_VIDEO_PREFIX}${row.id}/`))) {
      return json({ visit: present(row) });
    }
    if ((previous?.status === "pending" || (previous?.status === "rendering" && !expired)) ||
        (previous?.status === "failed" && input?.retry !== true)) {
      return json({ visit: present(row) });
    }

    const remotionVideo: RemotionVideoState = {
      status: "pending",
      jobId: crypto.randomUUID(),
      attempt: (previous?.attempt ?? 0) + 1,
      updatedAt: now,
    };
    const next = { ...saved, remotionVideo };
    if (await writeFinalStory(row, next)) {
      return json({
        visit: present({
          ...row,
          final_story: JSON.stringify(next),
          revision: row.revision + 1,
        })
      });
    }
  }
  return problem("動画の依頼が重なりました。少し待ってから再試行してください。", 409);
}

function remotionWorkerAuthorized(request: Request) {
  const expected = env.REMOTION_WORKER_SECRET?.trim();
  const authorization = request.headers.get("Authorization");
  if (expected) return authorization === `Bearer ${expected}`;
  const hostname = new URL(request.url).hostname;
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
}

function remotionStoryData(row: VisitRow, saved: SavedFinalStory) {
  const original = JSON.parse(row.original) as Original | null;
  const drafts = JSON.parse(row.drafts) as Draft[];
  const encounters = JSON.parse(row.encounters) as Student[];
  const hasCover = saved.illustration?.status === "ready" &&
    saved.illustration.key?.startsWith(IMAGE_OBJECT_PREFIX);
  return buildVisitorVideoData({
    visitorId: row.code,
    original,
    drafts,
    encounters,
    story: saved,
    coverImage: hasCover ? `/api/visits/${row.code}/image` : null,
  });
}

export async function claimRemotionJob(request: Request) {
  if (!remotionWorkerAuthorized(request)) return problem("動画レンダーワーカーの認証に失敗しました。", 401);
  const groups = await Promise.all((["pending", "rendering"] as const).map(async (status) => {
    const pattern = `"remotionVideo":{"status":"${status}"`;
    return getSupabaseConfig()
      ? supabaseRows<VisitRow>("visits", new URLSearchParams({
        select: "*", final_story: `like.*${pattern}*`, order: "finished_at.asc", limit: "10",
      }))
      : db().prepare("SELECT * FROM visits WHERE final_story LIKE ? ORDER BY finished_at ASC LIMIT 10")
        .bind(`%${pattern}%`).all<VisitRow>().then(({ results }) => results);
  }));
  const candidates = groups.flat().sort((left, right) => (left.finished_at ?? 0) - (right.finished_at ?? 0));

  for (const candidate of candidates) {
    if (!candidate.final_story) continue;
    const saved = JSON.parse(candidate.final_story) as SavedFinalStory;
    const queued = saved.remotionVideo;
    if (!queued?.jobId) continue;
    const now = Date.now();
    const expired = queued.status === "rendering" && (queued.leaseUntil ?? 0) <= now;
    if ((!expired && queued.status !== "pending") || (queued.retryAt ?? 0) > now) continue;
    if (expired && (queued.attempt ?? 1) >= REMOTION_MAX_ATTEMPTS) {
      await writeFinalStory(candidate, { ...saved, remotionVideo: {
        status: "failed", attempt: queued.attempt, updatedAt: now, message: REMOTION_WORKER_FAILURE,
      } });
      continue;
    }
    const leaseId = crypto.randomUUID();
    const jobId = expired ? crypto.randomUUID() : queued.jobId;
    const next = {
      ...saved,
      remotionVideo: {
        status: "rendering" as const,
        jobId,
        attempt: (queued.attempt ?? 1) + Number(expired),
        leaseId,
        startedAt: now,
        updatedAt: now,
        leaseUntil: now + REMOTION_LEASE_MS,
      },
    };
    if (!await writeFinalStory(candidate, next)) continue;
    const claimed = {
      ...candidate,
      final_story: JSON.stringify(next),
      revision: candidate.revision + 1,
    };
    return json({
      job: {
        visitorCode: candidate.code,
        jobId,
        leaseId,
        storyData: remotionStoryData(claimed, next),
      }
    });
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

async function updateRemotionJob(
  code: string,
  jobId: string,
  leaseId: string,
  update: (state: RemotionVideoState) => RemotionVideoState
) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await lookup(code);
    if (!row?.final_story) return null;
    const saved = JSON.parse(row.final_story) as SavedFinalStory;
    const current = saved.remotionVideo;
    if (current?.status !== "rendering" || current.jobId !== jobId || current.leaseId !== leaseId) return null;
    const next = { ...saved, remotionVideo: update(current) };
    if (await writeFinalStory(row, next)) {
      return {
        row: { ...row, final_story: JSON.stringify(next), revision: row.revision + 1 },
        saved: next,
      };
    }
  }
  return null;
}

export async function heartbeatRemotionJob(request: Request, code: string) {
  if (!remotionWorkerAuthorized(request)) return problem("動画レンダーワーカーの認証に失敗しました。", 401);
  const input = await request.json().catch(() => null) as { jobId?: string; leaseId?: string } | null;
  if (!input || !UUID.test(input.jobId ?? "") || !UUID.test(input.leaseId ?? "")) {
    return problem("動画ジョブの識別情報を確認できません。", 400);
  }
  const updated = await updateRemotionJob(code, input.jobId!, input.leaseId!, (current) => ({
    ...current,
    leaseUntil: Date.now() + REMOTION_LEASE_MS,
    updatedAt: Date.now(),
  }));
  return updated
    ? json({ status: "rendering" })
    : problem("この動画ジョブは期限切れか、すでに更新されています。", 409);
}

export async function failRemotionJob(request: Request, code: string) {
  if (!remotionWorkerAuthorized(request)) return problem("動画レンダーワーカーの認証に失敗しました。", 401);
  const input = await request.json().catch(() => null) as { jobId?: string; leaseId?: string; retryable?: boolean } | null;
  if (!input || !UUID.test(input.jobId ?? "") || !UUID.test(input.leaseId ?? "")) {
    return problem("動画ジョブの識別情報を確認できません。", 400);
  }
  const updated = await updateRemotionJob(code, input.jobId!, input.leaseId!, (current) => {
    const attempt = current.attempt ?? 1;
    const now = Date.now();
    return input.retryable !== false && attempt < REMOTION_MAX_ATTEMPTS ? {
      status: "pending", jobId: crypto.randomUUID(), attempt: attempt + 1,
      updatedAt: now, retryAt: now + 5_000 * attempt,
    } : {
      status: "failed", attempt, updatedAt: now, message: REMOTION_WORKER_FAILURE,
    };
  });
  return updated
    ? json({ visit: present(updated.row) })
    : problem("この動画ジョブは期限切れか、すでに更新されています。", 409);
}

async function saveRemotionVideo(key: string, bytes: Uint8Array) {
  const config = getSupabaseConfig();
  if (config) {
    const response = await fetchSupabase(config.url, config.key,
      `/storage/v1/object/${VIDEO_STORAGE_BUCKET}/${encodeStoragePath(key)}`, {
        method: "POST",
        headers: { "Content-Type": "video/mp4", "x-upsert": "true" },
        body: bytes
      });
    if (!response.ok) {
      console.error("supabase_remotion_video_upload_failed", { status: response.status });
      throw new Error("Could not save the Remotion video to Supabase Storage.");
    }
    return;
  }
  await bucket().put(key, bytes, { httpMetadata: { contentType: "video/mp4" } });
}

function completedRemotionUpload(state: RemotionVideoState | undefined, id: string, jobId: string, leaseId: string) {
  return state?.status === "completed" && state.jobId === jobId && state.leaseId === leaseId &&
    state.key === remotionVideoKey(id, jobId);
}

export async function uploadRemotionVideo(request: Request, code: string) {
  if (!remotionWorkerAuthorized(request)) return problem("動画レンダーワーカーの認証に失敗しました。", 401);
  const row = await lookup(code);
  if (!row) return unknownVisit();
  if (!row.final_story) return problem("物語を仕上げてからRemotion動画を保存してください。", 409);
  const jobId = request.headers.get("X-Remotion-Job-Id") ?? "";
  const leaseId = request.headers.get("X-Remotion-Lease-Id") ?? "";
  if (!UUID.test(jobId) || !UUID.test(leaseId)) {
    return problem("動画ジョブの識別情報を確認できません。", 400);
  }
  const saved = JSON.parse(row.final_story) as SavedFinalStory;
  // The first upload may have committed even if the renderer lost its HTTP
  // response. A retry of that exact completed job must be safe and successful.
  if (completedRemotionUpload(saved.remotionVideo, row.id, jobId, leaseId)) {
    return json({ visit: present(row) });
  }
  if (saved.remotionVideo?.status !== "rendering" ||
      saved.remotionVideo.jobId !== jobId || saved.remotionVideo.leaseId !== leaseId) {
    return problem("この動画ジョブは期限切れか、すでに更新されています。", 409);
  }
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "video/mp4") {
    return problem("MP4動画を送信してください。", 415);
  }
  const contentLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_VIDEO_BYTES) {
    return problem("動画は24 MB以下にしてください。", 413);
  }
  const bytes = await readVideoBytes(new Response(request.body));
  if (!bytes || bytes.length < 16 || String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp") {
    return problem("有効なMP4動画を読み取れませんでした。", 400);
  }
  if (!getSupabaseConfig() && !env.BUCKET) {
    return problem("動画ストレージの設定が必要です。", 503);
  }

  const key = remotionVideoKey(row.id, jobId);
  try {
    await saveRemotionVideo(key, bytes);
  } catch (error) {
    console.error("remotion_video_store_failed", {
      error: error instanceof Error ? error.name : "UnknownError"
    });
    return problem("Remotion動画を保存できませんでした。", 502);
  }

  const updated = await updateRemotionJob(code, jobId, leaseId, (current) => ({
    status: "completed",
    jobId,
    leaseId,
    attempt: current.attempt,
    updatedAt: Date.now(),
    key,
  }));
  if (!updated) {
    const latest = await lookup(code);
    const video = latest?.final_story ? (JSON.parse(latest.final_story) as SavedFinalStory).remotionVideo : undefined;
    if (latest && completedRemotionUpload(video, latest.id, jobId, leaseId)) return json({ visit: present(latest) });
    return problem("動画は保存されましたが、訪問者への関連付けを完了できませんでした。", 409);
  }
  return json({ visit: present(updated.row) });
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
      remotionVideoStatus: visit.remotionVideoStatus,
      remotionVideoMessage: visit.remotionVideoMessage,
      remotionVideoUrl: visit.remotionVideoUrl ? `/api/books/${refreshed.id}/remotion-video` : null,
      videoSections: buildVisitorVideoSections(remotionStoryData(refreshed, saved)),
    }
  });
}

export async function readBookRemotionInput(id: string) {
  const row = await lookupById(id);
  if (!row?.final_story) return unknownVisit();
  const saved = JSON.parse(row.final_story) as SavedFinalStory;
  const original = JSON.parse(row.original) as Original | null;
  const encounters = JSON.parse(row.encounters) as Student[];
  const hasCover = saved.illustration?.status === "ready" &&
    saved.illustration.key?.startsWith(IMAGE_OBJECT_PREFIX);
  return json({
    novel: { title: saved.title, body: saved.body },
    original: original ? { body: original.body } : null,
    encounters: encounters.map(({ source }) => ({ source: { motif: source.motif } })),
    coverUrl: hasCover ? `/api/books/${row.id}/cover` : null
  });
}

export async function readVisitRemotionInput(code: string) {
  const row = await lookup(code);
  if (!row) return unknownVisit();
  if (!row.final_story) return problem("物語を仕上げてからRemotion動画を生成してください。", 409);

  const story = JSON.parse(row.final_story) as SavedFinalStory;
  const original = JSON.parse(row.original) as Original | null;
  const drafts = JSON.parse(row.drafts) as Draft[];
  const encounters = JSON.parse(row.encounters) as Student[];
  const hasCover = story.illustration?.status === "ready" &&
    story.illustration.key?.startsWith(IMAGE_OBJECT_PREFIX);
  const storyData = buildVisitorVideoData({
    visitorId: row.code,
    original,
    drafts,
    encounters,
    story,
    coverImage: hasCover ? `/api/visits/${row.code}/image` : null
  });
  return json({ storyData });
}

async function readIllustrationForRow(request: Request, row: VisitRow | null) {
  if (!row?.final_story) return problem("挿絵はまだ準備できていません。", 404);
  const saved = JSON.parse(row.final_story) as SavedFinalStory;
  const key = saved.illustration?.key;
  if (saved.illustration?.status !== "ready" || !key?.startsWith(IMAGE_OBJECT_PREFIX)) {
    return problem("挿絵はまだ準備できていません。", 404);
  }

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
