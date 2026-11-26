import assert from "node:assert/strict";
import test from "node:test";
import { categories, demoStudents, genreFor, genres, students, validSelections } from "../lib/story-data.mjs";
import { appendDraft, compose, countCharacters, createOriginal, prepareDrafts } from "../lib/story.mjs";

function* allSelections(index = 0, chosen = {}) {
  if (index === categories.length) { yield chosen; return; }
  const { id, choices } = categories[index];
  for (const [key] of choices) yield* allSelections(index + 1, { ...chosen, [id]: key });
}

const example = { motivation: "inquiry", interest: "culture", action: "observe", quality: "empathy" };

test("the two genre answers cover exactly the twelve requested genres", () => {
  assert.equal(genreFor(example).label, "日常ミステリー");
  assert.equal(genreFor({ ...example, motivation: "care", interest: "people" }).label, "ヒューマンドラマ");
  assert.equal(genreFor({ ...example, motivation: "curiosity", interest: "unknown" }).label, "冒険ファンタジー");
  assert.equal(genreFor({ ...example, motivation: "inquiry", interest: "society" }).label, "シュール・不思議小説");
  assert.deepEqual(new Set(Array.from(allSelections(), (picks) => genreFor(picks).id)), new Set(Object.keys(genres)));
  assert.equal(Object.keys(genres).length, 12);
  assert.equal(validSelections({ ...example, action: ["observe", "reflect"] }), false);
  assert.equal(validSelections({ ...example, extra: "a" }), false);
  for (const category of categories) {
    assert.equal(new Set(category.choices.map(([, , shape]) => shape)).size, category.choices.length);
  }
});

test("a draft starts with one sentence and grows by one without resolving the story", () => {
  const first = createOriginal(example, "遥");
  const sequence = [students[0], students[1], students[2]];
  let previous = first;
  assert.equal(first.body, first.scene.opening);
  assert.match(first.body, /^[^。！？]+。$/u);
  assert.doesNotMatch(first.body, /常連|やかん/);
  for (const [index, student] of sequence.entries()) {
    const next = appendDraft(previous, sequence.slice(0, index), student);
    assert.ok(next.body.startsWith(previous.body + "\n\n"));
    const added = next.body.slice(previous.body.length + 2);
    assert.match(added, /^[^。！？]+。$/u);
    assert.ok(added.includes(student.name.replace(/\s/gu, "")));
    assert.ok(added.includes(student.source.motif));
    assert.equal(next.videoLines.length, 0);
    assert.doesNotMatch(next.body, /常連|やかん/);
    previous = next;
  }
  assert.match(previous.body, /看板の一文字が明滅/);
  assert.match(previous.body, /さっきの二拍に返事/);
  const final = compose(first, sequence, { final: true });
  assert.match(final.body, /常連/);
  assert.equal(final.title, "帰るつもりで、椅子を出した。");
});

test("every opening and every finished manuscript meet the format and retain the sources", () => {
  const visitor = "小野春夏秋冬山川海空花月星風光音";
  let count = 0;
  const titles = new Set();
  for (const selections of allSelections()) {
    const original = createOriginal(selections, visitor);
    assert.match(original.body, /^[^。！？]+。$/u);
    assert.ok(original.body.includes(visitor));
    for (let mask = 0; mask < 1 << demoStudents.length; mask++) {
      const sources = demoStudents.filter((_, index) => mask & (1 << index));
      const draft = compose(original, sources);
      assert.equal(draft.body.split("\n\n").length, sources.length + 1);
      const final = compose(original, sources, { final: true });
      assert.equal(final.body.split("\n\n").length, 4);
      assert.ok(final.body.startsWith(original.body));
      assert.ok(final.body.includes(visitor));
      assert.ok(final.body.includes(original.scene.action));
      assert.ok(final.body.includes(original.scene.quality));
      assert.equal(final.count, countCharacters(final.body));
      assert.equal(final.videoLines.length, 3);
      assert.ok(final.videoLines.every((line) => line && final.body.includes(line)));
      assert.match(final.body, /[。」]$/);
      demoStudents.forEach((student) => {
        for (const text of [draft.body, final.body]) {
          assert.equal(text.includes(student.source.motif), sources.includes(student));
          assert.equal(text.includes(student.name.replace(/\s/gu, "")), sources.includes(student),
            `${student.code} name presence in ${text === draft.body ? "draft" : "final"}`);
        }
      });
      assert.ok(final.count >= 140 && final.count <= 300);
      assert.equal(compose(original, [...sources].reverse(), { final: true }).body, final.body);
      assert.ok(!final.title.includes(visitor));
      titles.add(final.title);
      count++;
    }
  }
  assert.ok(titles.size >= 20);
  assert.equal(count, 2560);
});

test("all 60 student IDs extend the draft while the final fits the same limit", () => {
  const first = createOriginal(example, "遥");
  assert.deepEqual(students.map(({ code }) => code),
    Array.from({ length: 60 }, (_, index) => `K${String(index + 1).padStart(2, "0")}`));
  const drafts = prepareDrafts(first, students);
  assert.equal(drafts.length, 61);
  assert.equal(drafts.at(-1).story.body.split("\n\n").length, 61);
  students.forEach((student, index) => {
    const sentence = drafts[index + 1].story.body.split("\n\n").at(-1);
    assert.ok(sentence.includes(student.name.replace(/\s/gu, "")));
    assert.ok(sentence.includes(student.source.motif));
  });
  const final = compose(first, students, { final: true });
  assert.equal(final.body.split("\n\n").length, 4);
  assert.ok(final.count >= 140 && final.count <= 300);
});

test("student selections shape encounter drafts and finished novels", () => {
  const first = createOriginal(example, "遥");
  const student = { ...demoStudents[0], selections: example };
  const draft = appendDraft(first, [], student);
  for (const phrase of ["意味を探る気持ち", "文化の痕跡", "細部を観察し", "人の気持ちをくみ取り"]) {
    assert.ok(draft.body.includes(phrase));
  }

  const finished = compose(first, [student], { final: true });
  assert.ok(finished.body.includes("探究心・文化・観察・共感"));
  assert.ok(finished.count >= 140 && finished.count <= 300);
});

test("all four-category student profiles keep finished novels within the length limit", () => {
  const first = createOriginal(example, "遥");
  for (const selections of allSelections()) {
    const finished = compose(first, [{ ...demoStudents[0], selections }], { final: true });
    assert.ok(finished.count >= 140 && finished.count <= 300);
  }
});
