export async function backfillFlowers({ rows, selectionsFor, generate, save }) {
  let saved = 0;
  for (const row of rows) {
    const selections = selectionsFor(row);
    if (!selections || typeof selections !== "object" || Array.isArray(selections)) {
      throw new Error(`Invalid selections; stopped after ${saved} updates.`);
    }
    let flower;
    try {
      flower = await generate(selections);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown generation error.";
      throw new Error(`Flower generation failed after ${saved} updates: ${reason}`);
    }
    if (!await save(row, flower)) throw new Error(`Record changed; stopped after ${saved} updates.`);
    saved++;
  }
  return saved;
}
