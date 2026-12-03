import assert from "node:assert/strict";
import test from "node:test";
import { categories, demoStudents, students, validSelections } from "../lib/story-data.mjs";
import { compose, countCharacters, createOriginal, prepareDrafts } from "../lib/story.mjs";

function* allSelections(index = 0, chosen = {}) {
  if (index === categories.length) { yield chosen; return; }
  const { id, choices } = categories[index];
  for (const [key] of choices) yield* allSelections(index + 1, { ...chosen, [id]: key });
}

const example = { motivation: "inquiry", interest: "society", action: "observant", quality: "insight" };
const cakeOpening = (name) =>
  `${name}は町のケーキコンテストで、ぶどうを使った新作ケーキを作ろうと思いついた。`;

test("visitor answers start an unclassified grape-cake story", () => {
  const original = createOriginal(example, "遥");
  assert.equal(original.scene.genre, undefined);
  assert.equal(original.scene.version, 5);
  assert.equal(original.body, cakeOpening("遥"));
  assert.doesNotMatch(original.body, /光|山|海|夜|星|風/u);
  assert.equal(validSelections(example), true);
  assert.equal(validSelections({ ...example, action: ["observant", "analytical"] }), false);
  assert.equal(validSelections({ ...example, extra: "a" }), false);
  assert.equal(validSelections({ ...example, action: "observe" }), true);
  assert.equal(categories.map(({ choices }) => choices.length).join(), "9,8,9,8");
});

test("choosing one student completes a four-part novel of 140–200 characters", () => {
  const original = createOriginal(example, "遥");
  const student = {
    ...demoStudents[0],
    selections: { motivation: "inquiry", interest: "technology", action: "analytical", quality: "insight" }
  };
  const drafts = prepareDrafts(original, [student], "遥");
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].story.body, cakeOpening("遥"));
  assert.match(drafts[1].story.body, /三浦灯/u);
  assert.match(drafts[1].story.body, /分量を記録しながら味を比べ/u);

  const final = compose(original, [student], { final: true, visitorName: "遥", visitorCode: "AB23456789" });
  assert.equal(final.body.split("\n\n").length, 4);
  assert.ok(final.body.startsWith(cakeOpening("遥")));
  assert.match(final.body, /三浦灯/u);
  assert.match(final.body, /ケーキ/u);
  assert.ok(countCharacters(final.body) >= 140 && countCharacters(final.body) <= 200);
  assert.equal(final.count, countCharacters(final.body));
  assert.equal(final.videoLines.length, 3);
  assert.ok(final.videoLines.every((line) => final.body.includes(line)));

  const another = demoStudents[1];
  const singleStudentStory = compose(original, [student, another], { final: true });
  assert.ok(singleStudentStory.body.includes("三浦灯"));
  assert.ok(!singleStudentStory.body.includes("瀬戸雨音"));
});

test("visitor choices and every student profile keep the completed novel in range", () => {
  const visitor = "小野春夏秋冬花月";
  for (const selections of allSelections()) {
    const original = createOriginal(selections, visitor);
    assert.equal(original.scene.genre, undefined);
    assert.equal(original.body, cakeOpening(visitor));
    const final = compose(original, [demoStudents[0]], { final: true, visitorName: visitor });
    assert.equal(final.body.split("\n\n").length, 4);
    assert.equal(final.body.split("\n\n")[0], original.body);
    assert.ok(countCharacters(final.body) >= 140 && countCharacters(final.body) <= 200);
    assert.equal(final.count, countCharacters(final.body));
    assert.ok(!final.title.includes(visitor));
  }
  const original = createOriginal(example, visitor);
  for (const student of students) {
    const final = compose(original, [student], { final: true, visitorName: visitor });
    assert.equal(final.body.split("\n\n")[0], original.body);
    assert.ok(final.body.includes(student.name.replace(/\s/gu, "")));
    assert.ok(countCharacters(final.body) >= 140 && countCharacters(final.body) <= 200,
      `${student.code} should fit the character-count range`);
  }
});

test("student action patterns shape the fallback novel", () => {
  const original = createOriginal(example, "遥");
  const cases = [
    ["analytical", "材料の分量を記録しながら味を比べ"],
    ["observant", "クリームと生地の違いを見比べ"],
    ["experimental", "材料を一つずつ変えて味見し"],
    ["dialogue", "二人で感じた味の違いを話し合い"]
  ];
  for (const [action, phrase] of cases) {
    const student = { ...demoStudents[0], selections: { action, quality: "insight" } };
    const story = compose(original, [student], { final: true });
    assert.ok(story.body.includes(phrase));
  }
});
