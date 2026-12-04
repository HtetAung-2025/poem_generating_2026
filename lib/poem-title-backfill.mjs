function findPoem(row, field) {
  const value = row[field] ? JSON.parse(row[field]) : null;
  const poem = field === "poem_work" ? value : value?.poem;
  return poem?.status === "ready" && typeof poem.text === "string" && poem.text.trim() && !poem.title
    ? { value, poem } : null;
}

export async function backfillPoemTitles({ rows, readRow, updateRow, titleForPoem }) {
  let updated = 0;
  for (const original of rows) {
    for (const field of ["poem_work", "legacy_poem"]) {
      let row = await readRow(original.id);
      if (!row) throw new Error("A visit disappeared during title generation.");
      const target = findPoem(row, field);
      if (!target) continue;
      const title = await titleForPoem(target.poem.text, row.visitor_name, target.value.studentName);
      if (typeof title !== "string" || !title.trim()) throw new Error("Title generation returned an invalid title.");
      let saved = false;
      for (let attempt = 0; attempt < 6; attempt++) {
        row = await readRow(original.id);
        if (!row) throw new Error("A visit disappeared during title generation.");
        const latest = findPoem(row, field);
        if (!latest) {
          const value = row[field] ? JSON.parse(row[field]) : null;
          const poem = field === "poem_work" ? value : value?.poem;
          if (poem?.status === "ready" && poem.text === target.poem.text && poem.title) { saved = true; break; }
          throw new Error("A poem changed during title generation; retry the backfill.");
        }
        if (latest.poem.text !== target.poem.text) throw new Error("A poem changed during title generation; retry the backfill.");
        const value = field === "poem_work"
          ? { ...latest.value, title }
          : { ...latest.value, poem: { ...latest.poem, title } };
        if (await updateRow(row.id, row.revision, field, JSON.stringify(value))) {
          updated++;
          saved = true;
          break;
        }
      }
      if (!saved) throw new Error("The poem was updated concurrently; retry the backfill.");
    }
  }
  return updated;
}
