import { readBookRemotionVideo } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return readBookRemotionVideo(request, (await params).id);
}
export const HEAD = GET;
