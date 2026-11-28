import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { students } from "../lib/story-data.mjs";
import { temporaryStudent } from "../lib/second-chapter.mjs";
import { fetchSupabase, supabaseJson } from "../lib/supabase-rest.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const wrangler = path.join(root, "node_modules", ".bin", "wrangler");
const dryRun = process.argv.includes("--dry-run");
const bucket = "novel-videos";
const localBucket = "novel-local-videos";
const videoPrefix = "ai-videos/";
const maxVideoBytes = 24 * 1024 * 1024;
const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim();

if (!dryRun && (!url || !key)) {
  throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in .dev.vars before migrating.");
}
if ((url && !key) || (!url && key)) {
  throw new Error("Both SUPABASE_URL and SUPABASE_SECRET_KEY must be configured together.");
}

function readLocalVisits() {
  const output = execFileSync(wrangler, [
    "d1", "execute", "DB",
    "--config", "wrangler.local.json",
    "--local", "--persist-to", ".wrangler/state",
    "--command", "SELECT * FROM visits ORDER BY rowid",
    "--json"
  ], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const result = JSON.parse(output);
  if (!Array.isArray(result) || !Array.isArray(result[0]?.results)) {
    throw new Error("Wrangler returned an unexpected local database export.");
  }
  return result[0].results;
}

function fetchLocalObject(key, maxBytes) {
  const output = execFileSync(wrangler, [
    "r2", "object", "get", `${localBucket}/${key}`,
    "--config", "wrangler.local.json",
    "--local", "--persist-to", ".wrangler/state", "--pipe"
  ], { cwd: root, encoding: "buffer", maxBuffer: maxBytes + 1024 * 1024 });
  if (output.length > maxBytes) throw new Error("A local media object exceeds its migration size limit.");
  return output;
}

async function uploadObject(bucketName, objectKey, bytes, contentType) {
  const response = await fetchSupabase(url, key,
    `/storage/v1/object/${bucketName}/${objectKey.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST",
      headers: { "Content-Type": contentType, "x-upsert": "true" },
      body: bytes
    });
  if (!response.ok) {
    console.error("Could not migrate a media object", { status: response.status });
    throw new Error(`Supabase Storage upload failed (HTTP ${response.status}).`);
  }
}

async function insertMissingRows(table, rows, conflict) {
  for (let offset = 0; offset < rows.length; offset += 100) {
    const batch = rows.slice(offset, offset + 100);
    await supabaseJson(url, key, `/rest/v1/${table}?on_conflict=${conflict}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify(batch)
    });
  }
}

const visits = readLocalVisits();
console.log(`Found ${students.length} student records and ${visits.length} local visits.`);
if (dryRun) {
  console.log("Dry run only; no Supabase data was changed.");
  process.exit(0);
}

await insertMissingRows("students", students.map((student) => ({
  code: student.code,
  booth: student.booth,
  data: temporaryStudent(student)
})), "code");

let migratedVideos = 0;
for (const visit of visits) {
  if (visit.video_status === "ready" && visit.video_key?.startsWith(videoPrefix)) {
    const bytes = fetchLocalObject(visit.video_key, maxVideoBytes);
    await uploadObject(bucket, visit.video_key, bytes, "video/mp4");
    migratedVideos++;
  }
  const chapter = visit.second_chapter ? JSON.parse(visit.second_chapter) : null;
  const cover = chapter?.illustration;
  if (cover?.status === "ready" && typeof cover.key === "string" && cover.key.startsWith(`ai-images/${visit.id}/`)) {
    const bytes = fetchLocalObject(cover.key, 8 * 1024 * 1024);
    await uploadObject("novel-images", cover.key, bytes, "image/jpeg");
  }
  await insertMissingRows("visits", [visit], "code");
}

console.log(`Migration complete: ${students.length} students, ${visits.length} visits, ${migratedVideos} videos.`);
console.log("The local .wrangler/state data was not deleted or changed.");
