import { backfillFlowers } from "../lib/flower-backfill.mjs";
import { GeminiStoryError, generateFlower, validateFlowerSelections } from "../lib/gemini-story.mjs";
import { supabaseJson } from "../lib/supabase-rest.mjs";

const apply = process.argv[2] === "--apply";
if (process.argv.length > 3 || (process.argv[2] && !apply && process.argv[2] !== "--dry-run")) {
  throw new Error("Usage: backfill-flowers.mjs [--dry-run|--apply]");
}
const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim();
const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim() || undefined;
if (!url || !key || (apply && !apiKey)) {
  throw new Error("Set SUPABASE_URL, SUPABASE_SECRET_KEY and GEMINI_API_KEY in .dev.vars.");
}
const project = new URL(url);
if (project.protocol !== "https:" || !project.hostname.endsWith(".supabase.co")) {
  throw new Error("SUPABASE_URL must be an HTTPS Supabase project URL.");
}

async function generateWithRateLimit(selections) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await generateFlower({ apiKey, model, selections });
    } catch (error) {
      if (!(error instanceof GeminiStoryError) || error.status !== 429 || attempt >= 2) throw error;
      console.error("Gemini rate limit reached; retrying in 65 seconds.");
      await new Promise((resolve) => setTimeout(resolve, 65_000));
    }
  }
}

for (const table of ["ID", "students"]) {
  const isVisitor = table === "ID";
  const identifier = isVisitor ? "id" : "code";
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    const query = new URLSearchParams({
      select: isVisitor ? "id,selections,flowers" : "code,data,flowers",
      flowers: "is.null", order: `${identifier}.asc`, limit: "100", offset: String(offset)
    });
    const page = await supabaseJson(url, key, `/rest/v1/${table}?${query}`);
    if (!Array.isArray(page)) throw new Error(`Invalid ${table} response.`);
    rows.push(...page);
    if (page.length < 100) break;
  }
  console.log(`${table}: ${rows.length} records need a flower.`);
  for (const row of rows) {
    const selections = isVisitor ? JSON.parse(row.selections) : row.data?.selections;
    if (!selections || typeof selections !== "object" || Array.isArray(selections)) {
      throw new Error(`Invalid selections in ${table}; no updates started for this table.`);
    }
    validateFlowerSelections(selections);
  }
  if (!apply) continue;
  const count = await backfillFlowers({
    rows,
    selectionsFor: (row) => isVisitor ? JSON.parse(row.selections) : row.data?.selections,
    generate: generateWithRateLimit,
    async save(row, flowers) {
      const query = new URLSearchParams({
        select: identifier, [identifier]: `eq.${row[identifier]}`, flowers: "is.null",
        [isVisitor ? "selections" : "data"]: `eq.${isVisitor ? row.selections : JSON.stringify(row.data)}`
      });
      const updated = await supabaseJson(url, key, `/rest/v1/${table}?${query}`, {
        method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ flowers })
      });
      if (!Array.isArray(updated)) throw new Error(`Invalid ${table} update response.`);
      return updated.length === 1;
    }
  });
  console.log(`${table}: saved ${count} flower names.`);
}
