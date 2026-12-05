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
const localStudents = readLocalRows("students");
console.log(`Found ${students.length} student records, ${visits.length} local visits and ${poems.length} poem records.`);
if (dryRun) {
  console.log("Dry run only; no Supabase data was changed.");
  process.exit(0);
}

await insertMissingRows("students", students.map((student) => {
  const saved = localStudents.find((item) => item.code === student.code);
  return {
    code: student.code, booth: student.booth,
    data: saved ? JSON.parse(saved.data) : temporaryStudent(student),
    hanakotaba: saved?.hanakotaba ?? null, flowers: saved?.flowers ?? null
  };
}), "code");

for (const student of localStudents.filter((item) => item.hanakotaba || item.flowers)) {
  const query = new URLSearchParams({ select: "data,hanakotaba,flowers", code: `eq.${student.code}`, limit: "1" });
  const existing = await supabaseJson(url, key, `/rest/v1/students?${query}`);
  if (!Array.isArray(existing) || !existing[0]) throw new Error("The Supabase student could not be verified.");
  const local = JSON.parse(student.data);
  if (["motivation", "interest", "action", "quality"].some((id) =>
    local.selections?.[id] !== existing[0].data.selections?.[id])) {
    throw new Error("A local student profile differs from Supabase; resolve the conflict before migrating its flower phrase.");
  }
  for (const field of ["hanakotaba", "flowers"]) {
    if (!student[field]) continue;
    if (existing[0][field] && existing[0][field] !== student[field]) {
      throw new Error(`A local student ${field} differs from Supabase; resolve the conflict before migrating.`);
    }
    if (existing[0][field]) continue;
    const filter = new URLSearchParams({
      select: "code", code: `eq.${student.code}`, data: `eq.${JSON.stringify(existing[0].data)}`, [field]: "is.null"
    });
    const result = await supabaseJson(url, key, `/rest/v1/students?${filter}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ [field]: student[field] })
    });
    if (!Array.isArray(result) || !result.length) throw new Error("The student profile changed; retry the migration.");
  }
}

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
  const query = new URLSearchParams({ select: "id,selections,hanakotaba,flowers", code: `eq.${visit.code}`, limit: "1" });
  const saved = await supabaseJson(url, key, `/rest/v1/ID?${query}`);
  if (!Array.isArray(saved) || saved[0]?.id !== visit.id) {
    throw new Error("The Supabase visitor ID could not be verified; poem migration stopped.");
  }
  for (const field of ["hanakotaba", "flowers"]) {
    if (!visit[field]) continue;
    if (visit.selections !== saved[0].selections || (saved[0][field] && visit[field] !== saved[0][field])) {
      throw new Error(`A visitor ${field} differs from Supabase; resolve the conflict before migrating.`);
    }
    if (saved[0][field]) continue;
    const filter = new URLSearchParams({
      select: "id", id: `eq.${visit.id}`, selections: `eq.${visit.selections}`, [field]: "is.null"
    });
    const result = await supabaseJson(url, key, `/rest/v1/ID?${filter}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ [field]: visit[field] })
    });
    if (!Array.isArray(result) || !result.length) throw new Error("The visitor changed; retry the migration.");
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
