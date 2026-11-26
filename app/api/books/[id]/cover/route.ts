import { readBookCover } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return readBookCover(request, (await params).id);
}
export const HEAD = GET;
