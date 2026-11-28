import { createSecondChapter, readSecondChapter } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };
export async function GET(request: Request, { params }: Context) {
  return readSecondChapter(request, (await params).code);
}
export async function POST(request: Request, { params }: Context) {
  return createSecondChapter(request, (await params).code);
}
