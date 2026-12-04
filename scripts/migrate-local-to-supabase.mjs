import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { students } from "../lib/story-data.mjs";
import { temporaryStudent } from "../lib/second-chapter.mjs";
import { supabaseJson } from "../lib/supabase-rest.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const wrangler = path.join(root, "node_modules", ".bin", "wrangler");
const dryRun = process.argv.includes("--dry-run");
const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim();

if (!dryRun && (!url || !key)) {
  throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in .dev.vars before migrating.");
}
if ((url && !key) || (!url && key)) {
  throw new Error("Both SUPABASE_URL and SUPABASE_SECRET_KEY must be configured together.");
}

function readLocalRows(table) {
  const output = execFileSync(wrangler, [
    "d1", "execute", "DB",
    "--config", "wrangler.local.json",
    "--local", "--persist-to", ".wrangler/state",
    "--command", `SELECT * FROM "${table}" ORDER BY rowid`,
    "--json"
  ], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const result = JSON.parse(output);
  if (!Array.isArray(result) || !Array.isArray(result[0]?.results)) {
    throw new Error("Wrangler returned an unexpected local database export.");
  }
  return result[0].results;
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

const visits = readLocalRows("ID");
const poems = readLocalRows("generated-poems");
console.log(`Found ${students.length} student records, ${visits.length} local visits and ${poems.length} poem records.`);
if (dryRun) {
  console.log("Dry run only; no Supabase data was changed.");
  process.exit(0);
}

await insertMissingRows("students", students.map((student) => ({
  code: student.code,
  booth: student.booth,
  data: temporaryStudent(student)
})), "code");

for (const visit of visits) {
  const query = new URLSearchParams({ select: "id,code", code: `eq.${visit.code}`, limit: "1" });
  const existing = await supabaseJson(url, key, `/rest/v1/ID?${query}`);
  if (!Array.isArray(existing)) throw new Error("Supabase returned an invalid visit.");
  if (existing[0] && existing[0].id !== visit.id) {
    throw new Error("A visitor code belongs to a different ID in Supabase; resolve the conflict before migrating.");
  }
}
for (const visit of visits) {
  await insertMissingRows("ID", [visit], "code");
  const query = new URLSearchParams({ select: "id", code: `eq.${visit.code}`, limit: "1" });
  const saved = await supabaseJson(url, key, `/rest/v1/ID?${query}`);
  if (!Array.isArray(saved) || saved[0]?.id !== visit.id) {
    throw new Error("The Supabase visitor ID could not be verified; poem migration stopped.");
  }
}
for (const poem of poems) {
  const query = new URLSearchParams({ select: "poem_work,legacy_poem", visit_id: `eq.${poem.visit_id}`, limit: "1" });
  const existing = await supabaseJson(url, key, `/rest/v1/generated-poems?${query}`);
  if (!Array.isArray(existing)) throw new Error("Supabase returned an invalid poem.");
  if (existing[0] && (["poem_work", "legacy_poem"].some((field) =>
    poem[field] !== null && poem[field] !== existing[0][field]))) {
    throw new Error("A local poem differs from the Supabase copy; resolve the conflict before migrating.");
  }
}
await insertMissingRows("generated-poems", poems, "visit_id");

console.log(`Migration complete; checked ${students.length} students, ${visits.length} visits, ${poems.length} poem records.`);
console.log("The local .wrangler/state data was not deleted or changed.");
