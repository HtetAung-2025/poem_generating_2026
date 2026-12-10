import { supabaseJson } from "../lib/supabase-rest.mjs";

const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim();
if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are required.");

const selections = {
  motivation: "inquiry",
  interest: "people",
  action: "intuitive",
  quality: "ideas"
};

const rows = await supabaseJson(url, key, "/rest/v1/students?select=code,data&order=code.asc");
if (!Array.isArray(rows)) throw new Error("Supabase returned an invalid student list.");

for (const row of rows) {
  const data = row?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`Invalid data for student ${row?.code ?? "unknown"}.`);
  }
  const updated = await supabaseJson(url, key, `/rest/v1/students?code=eq.${encodeURIComponent(row.code)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      data: { ...data, selections, selectionsTemporary: false },
      hanakotaba: null,
      flowers: null
    })
  });
  if (updated !== null && typeof updated !== "object") throw new Error(`Could not update student ${row.code}.`);
  console.log(`Activated placeholder profile: ${row.code}`);
}

console.log(`Updated ${rows.length} student profiles.`);
