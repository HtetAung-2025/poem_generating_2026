import { generateSecondChapterPoem } from "@/lib/visits-server";

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const body = await request.text();
  let input: unknown = {};
  if (body.trim()) {
    try {
      input = JSON.parse(body);
    } catch {
      return Response.json({ error: "思い出の入力を確認してください。" }, { status: 400 });
    }
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return Response.json({ error: "思い出の入力を確認してください。" }, { status: 400 });
  }
  const memory = "memory" in input ? input.memory : "";
  return generateSecondChapterPoem((await params).code, memory);
}
