import { readPoemGallery } from "@/lib/visits-server";

export const dynamic = "force-dynamic";
export async function GET() {
  return readPoemGallery();
}
