import { changeVisit, readVisit } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };
export async function GET(_request: Request, { params }: Context) {
  return readVisit((await params).code);
}
export async function POST(request: Request) {
  return changeVisit(request);
}
