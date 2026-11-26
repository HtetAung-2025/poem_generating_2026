import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { genres } from "../lib/story-data.mjs";
import { GENRE_FOLDERS } from "../lib/genre-background.mjs";
import { encodeStoragePath, fetchSupabase } from "../lib/supabase-rest.mjs";

const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim();
if (!url || !key) {
  throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in .dev.vars first.");
}

const bucket = "genre-backgrounds";
const root = process.cwd();
const files = Object.keys(genres).flatMap((genreId) => {
  const folder = GENRE_FOLDERS[genreId];
  if (!folder) throw new Error(`Missing background folder mapping for genre "${genreId}".`);
  return Array.from({ length: 20 }, (_, index) => {
    const filename = `${String(index + 1).padStart(2, "0")}.webp`;
    return {
      genreId,
      filename,
      source: join(root, "public/art/genres/Novel-Genre-Backgrounds", folder, filename),
      storagePath: `genres/${genreId}/${filename}`
    };
  });
});

for (const [index, file] of files.entries()) {
  const bytes = await readFile(file.source);
  if (bytes.length > 8 * 1024 * 1024 ||
      bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 12) !== "WEBP") {
    throw new Error(`Invalid or oversized WebP background: ${file.source}`);
  }
  const response = await fetchSupabase(url, key,
    `/storage/v1/object/${bucket}/${encodeStoragePath(file.storagePath)}`, {
      method: "POST",
      headers: { "Content-Type": "image/webp", "x-upsert": "true" },
      body: bytes
    });
  if (!response.ok) {
    console.error("supabase_genre_background_upload_failed", {
      genre: file.genreId, image: file.filename, status: response.status
    });
    throw new Error(`Could not upload ${file.genreId}/${file.filename} (HTTP ${response.status}).`);
  }
  if ((index + 1) % 20 === 0 || index + 1 === files.length) {
    console.log(`Uploaded ${index + 1}/${files.length} genre backgrounds.`);
  }
}
