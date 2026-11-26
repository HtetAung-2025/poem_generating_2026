import { readVisitRemotionInput } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };
export async function GET(_request: Request, { params }: Context) {
  return readVisitRemotionInput((await params).code);
}
