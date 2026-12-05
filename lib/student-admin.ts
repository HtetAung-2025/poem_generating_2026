import { env } from "cloudflare:workers";
import { getSupabaseConfig } from "./supabase";
import { supabaseJson } from "./supabase-rest.mjs";
import { validStudentSelections } from "./student-profiles.mjs";
import type { Selections, Student } from "./visit-types";

const CODE = /^K\d{2}$/;
const encoder = new TextEncoder();

function response(payload: object, status = 200) {
  return Response.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}

function passwordMatches(request: Request, password: string) {
  const candidate = request.headers.get("X-Student-Admin-Password");
  if (!candidate) return false;
  const left = encoder.encode(candidate);
  const right = encoder.encode(password);
  let difference = left.length ^ right.length;
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

function authorize(request: Request) {
  const password = env.STUDENT_ADMIN_PASSWORD?.trim();
  if (!password || password.length < 16) {
    return response({ error: "Set a staff password of at least 16 characters in the server environment." }, 503);
  }
  if (!passwordMatches(request, password)) {
    return response({ error: "スタッフ用パスワードを確認してください。" }, 401);
  }
  return null;
}

function config() {
  const value = getSupabaseConfig();
  if (!value) throw new Error("Supabase must be configured before student profiles can be edited.");
  return value;
}

async function findStudent(code: string) {
  const { url, key } = config();
  const query = new URLSearchParams({ select: "data", code: `eq.${code}`, limit: "1" });
  const rows = await supabaseJson(url, key, `/rest/v1/students?${query}`) as { data: Student }[];
  if (!Array.isArray(rows)) throw new Error("Supabase returned an invalid student response.");
  return rows[0]?.data;
}

export async function listAdminStudents(request: Request) {
  const denied = authorize(request);
  if (denied) return denied;
  const supabase = getSupabaseConfig();
  if (!supabase) return response({ error: "Supabaseを設定してから学生プロフィールを編集してください。" }, 503);
  const { url, key } = supabase;
  const query = new URLSearchParams({ select: "data", order: "code.asc" });
  const rows = await supabaseJson(url, key, `/rest/v1/students?${query}`) as { data: Student }[];
  if (!Array.isArray(rows)) throw new Error("Supabase returned an invalid student list.");
  return response({ students: rows.map(({ data }) => data) });
}

export async function updateStudentSelections(request: Request, code: string) {
  const denied = authorize(request);
  if (denied) return denied;
  if (!CODE.test(code)) return response({ error: "学生IDを確認してください。" }, 404);
  const input = await request.json().catch(() => null) as { selections?: Selections } | null;
  if (!input?.selections || !validStudentSelections(input.selections)) {
    return response({ error: "4つのカテゴリから1つずつ選んでください。" }, 400);
  }

  if (!getSupabaseConfig()) {
    return response({ error: "Supabaseを設定してから学生プロフィールを編集してください。" }, 503);
  }
  const existing = await findStudent(code);
  if (!existing) return response({ error: "学生IDが見つかりません。" }, 404);
  const changed = existing.selectionsTemporary === true ||
    Object.entries(input.selections).some(([id, value]) => existing.selections?.[id] !== value);
  const { url, key } = config();
  const query = new URLSearchParams({ code: `eq.${code}`, select: "data" });
  const updated = await supabaseJson(url, key, `/rest/v1/students?${query}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({
      data: { ...existing, selections: input.selections, selectionsTemporary: false },
      ...(changed ? { hanakotaba: null, flowers: null } : {})
    })
  }) as { data: Student }[];
  if (!Array.isArray(updated) || !updated[0]) {
    return response({ error: "学生プロフィールを保存できませんでした。もう一度お試しください。" }, 409);
  }
  return response({ student: updated[0].data });
}
