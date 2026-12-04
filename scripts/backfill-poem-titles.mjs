import { generateGeminiPoemTitle } from "../lib/gemini-story.mjs";
import { backfillPoemTitles } from "../lib/poem-title-backfill.mjs";
import { supabaseJson } from "../lib/supabase-rest.mjs";

const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim();
const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim() || undefined;
if (!url || !key || !apiKey) throw new Error("Set SUPABASE_URL, SUPABASE_SECRET_KEY and GEMINI_API_KEY in .dev.vars.");

const columns = "visit_id,revision,poem_work,legacy_poem,visitor:ID!inner(visitor_name)";
function asRow(row) {
  return { ...row, id: row.visit_id, visitor_name: row.visitor.visitor_name };
}
const rows = [];
for (let offset = 0; ; offset += 500) {
  const query = new URLSearchParams({ select: columns, order: "visit_id.asc", limit: "500", offset: String(offset) });
  const page = await supabaseJson(url, key, `/rest/v1/generated-poems?${query}`);
  if (!Array.isArray(page)) throw new Error("Supabase returned an invalid visit list.");
  rows.push(...page.map(asRow));
  if (page.length < 500) break;
}

const updated = await backfillPoemTitles({
  rows,
  async readRow(id) {
    const query = new URLSearchParams({ select: columns, visit_id: `eq.${id}`, limit: "1" });
    const result = await supabaseJson(url, key, `/rest/v1/generated-poems?${query}`);
    if (!Array.isArray(result)) throw new Error("Supabase returned an invalid visit.");
    return result[0] ? asRow(result[0]) : null;
  },
  async updateRow(id, revision, field, value) {
    const query = new URLSearchParams({ select: "visit_id", visit_id: `eq.${id}`, revision: `eq.${revision}` });
    const result = await supabaseJson(url, key, `/rest/v1/generated-poems?${query}`, {
      method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ [field]: value, revision: revision + 1 })
    });
    if (!Array.isArray(result)) throw new Error("Supabase returned an invalid update.");
    return result.length > 0;
  },
  titleForPoem(text, visitorName, studentName) {
    return generateGeminiPoemTitle({ apiKey, model, text, visitorName, studentName });
  }
});
console.log(`Added titles to ${updated} saved poems.`);
