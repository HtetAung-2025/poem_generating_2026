import { generateSecondChapterImage, readSecondChapterImage } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };
export async function GET(request: Request, { params }: Context) {
  return readSecondChapterImage(request, (await params).code);
}
export const HEAD = GET;
export async function POST(_request: Request, { params }: Context) {
  return generateSecondChapterImage((await params).code);
}
