import { createPoemExperience, readPoemExperience } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };

export async function GET(request: Request, { params }: Context) {
  return readPoemExperience(request, (await params).code);
}

export async function POST(request: Request, { params }: Context) {
  return createPoemExperience(request, (await params).code);
}
