import { readIllustration } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };
export async function GET(request: Request, { params }: Context) {
  return readIllustration(request, (await params).code);
}
export const HEAD = GET;
