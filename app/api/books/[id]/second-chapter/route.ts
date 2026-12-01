import { readGallerySecondChapter } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  return readGallerySecondChapter((await params).id);
}
