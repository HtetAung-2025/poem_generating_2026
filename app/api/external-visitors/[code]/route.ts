import { categories } from "@/lib/story-data.mjs";

export const dynamic = "force-dynamic";

type JsonRecord = Record<string, unknown>;
type Context = { params: Promise<{ code: string }> };

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function findVisitor(value: unknown, depth = 0): JsonRecord | null {
  if (depth > 3) return null;
  const root = Array.isArray(value) ? value[0] : value;
  const record = asRecord(root);
  if (!record) return null;
  if ("visitorName" in record || "visitor_name" in record || "name" in record || "selections" in record) return record;

  for (const key of ["visitor", "visit", "visitors", "visits", "data", "result"]) {
    const nested = findVisitor(record[key], depth + 1);
    if (nested) return nested;
  }
  return depth === 0 ? record : null;
}

export async function GET(_request: Request, { params }: Context) {
  const { code } = await params;
  if (!/^[A-Za-z0-9]{1,64}$/.test(code)) {
    return Response.json({ error: "受付コードを確認してください。" }, { status: 400 });
  }

  let response: Response;
  try {
    const url = new URL("/api/visits", "https://visitor-id-system-zeta.vercel.app");
    url.searchParams.set("code", code);
    response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    return Response.json({ error: "Visitor IDアプリに接続できませんでした。" }, { status: 502 });
  }

  if (!response.ok) {
    return Response.json({
      error: response.status === 404
        ? "この受付コードの来場者情報が見つかりませんでした。"
        : "Visitor IDアプリから情報を取得できませんでした。"
    }, { status: response.status === 404 ? 404 : 502 });
  }

  const payload = await response.json().catch(() => null) as unknown;
  const record = findVisitor(payload);
  if (!record) {
    return Response.json({ error: "Visitor IDアプリの応答を読み取れませんでした。" }, { status: 502 });
  }

  const visitorName = typeof record.visitorName === "string" ? record.visitorName
    : typeof record.visitor_name === "string" ? record.visitor_name
      : typeof record.name === "string" ? record.name : "";
  const rawSelections = asRecord(record.selections);
  const selections: Record<string, string> = {};
  if (rawSelections) {
    for (const { id, label, choices } of categories) {
      const value = rawSelections[id] ?? rawSelections[label];
      if (typeof value !== "string") continue;
      const normalized = choices.find(([key, choiceLabel]) =>
        key.toLowerCase() === value.trim().toLowerCase() || choiceLabel === value.trim()
      )?.[0];
      if (normalized) selections[id] = normalized;
    }
  }
  const completeProfile = categories.every(({ id }) => Boolean(selections[id]));

  if (!visitorName.trim() || !completeProfile) {
    return Response.json({
      error: "来場者名または保存されたプロフィールの選択肢が不足しているため、IDを表示できません。"
    }, { status: 422 });
  }

  const hanakotaba = typeof record.hanakotaba === "string" ? record.hanakotaba : null;
  const flowers = typeof record.flowers === "string" ? record.flowers : null;
  const profileInformation = record.profileInformation ?? record.profile_information ?? record.profile ?? null;

  return Response.json({
    visitor: { code, visitorName: visitorName.trim(), hanakotaba, flowers, selections, profileInformation }
  }, { headers: { "Cache-Control": "no-store" } });
}
