import { readBoothVisitor } from "@/lib/visits-server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return readBoothVisitor(request);
}
