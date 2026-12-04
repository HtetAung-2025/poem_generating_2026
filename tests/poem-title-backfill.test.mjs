import assert from "node:assert/strict";
import test from "node:test";
import { backfillPoemTitles } from "../lib/poem-title-backfill.mjs";

test("backfill saves both poem titles and preserves concurrent changes", async () => {
  const row = {
    id: "test", revision: 1, visitor_name: "訪問者",
    poem_work: JSON.stringify({ status: "ready", text: "新しい詩", studentName: "学生" }),
    legacy_poem: JSON.stringify({ studentName: "学生", poem: { status: "ready", text: "古い詩" } })
  };
  let conflict = true;
  const titles = [];
  const updated = await backfillPoemTitles({
    rows: [{ id: row.id }],
    readRow: async () => ({ ...row }),
    updateRow: async (_id, revision, field, value) => {
      if (conflict) {
        conflict = false;
        const work = JSON.parse(row.poem_work);
        row.poem_work = JSON.stringify({ ...work, extra: "concurrent" });
        row.revision++;
        return false;
      }
      assert.equal(revision, row.revision);
      row[field] = value;
      row.revision++;
      return true;
    },
    titleForPoem: async (text, visitor, student) => {
      assert.equal(visitor, "訪問者");
      assert.equal(student, "学生");
      titles.push(text);
      return text === "新しい詩" ? "新しい題名" : "古い題名";
    }
  });
  assert.equal(updated, 2);
  assert.deepEqual(titles, ["新しい詩", "古い詩"]);
  assert.equal(JSON.parse(row.poem_work).extra, "concurrent");
  assert.equal(JSON.parse(row.poem_work).title, "新しい題名");
  assert.equal(JSON.parse(row.legacy_poem).poem.title, "古い題名");
  assert.equal(await backfillPoemTitles({
    rows: [{ id: row.id }], readRow: async () => ({ ...row }),
    updateRow: async () => { throw new Error("unexpected update"); },
    titleForPoem: async () => { throw new Error("unexpected generation"); }
  }), 0);
});

test("backfill stops rather than applying a title to changed poem text", async () => {
  const row = { id: "test", revision: 1, visitor_name: "訪問者",
    poem_work: JSON.stringify({ status: "ready", text: "元の詩" }), legacy_poem: null };
  await assert.rejects(backfillPoemTitles({
    rows: [{ id: row.id }],
    readRow: async () => ({ ...row }),
    updateRow: async () => { throw new Error("must not save"); },
    titleForPoem: async () => {
      row.poem_work = JSON.stringify({ status: "ready", text: "別の詩" });
      row.revision++;
      return "元の詩の題名";
    }
  }), /poem changed/);
});
