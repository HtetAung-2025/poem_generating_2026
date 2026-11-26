import { readRemotionStatus } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };
export async function GET(_request: Request, { params }: Context) {
  return readRemotionStatus((await params).code);
}
