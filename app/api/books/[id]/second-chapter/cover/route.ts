import { readGallerySecondChapterCover } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return readGallerySecondChapterCover(request, (await params).id);
}
