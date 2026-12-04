import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { categories, validSelections } from "../lib/story-data.mjs";

const bundle = await build({
  entryPoints: [new URL("../app/id-quiz.ts", import.meta.url).pathname],
  bundle: true, platform: "node", format: "cjs", write: false
});
const compiled = { exports: {} };
new Function("module", "exports", "require", bundle.outputFiles[0].text)(
  compiled, compiled.exports, createRequire(import.meta.url)
);
const { describeQuizResults, quizCategories, quizQuestions } = compiled.exports;

const visualBundle = await build({
  entryPoints: [new URL("../app/visual.tsx", import.meta.url).pathname],
  bundle: true, platform: "node", format: "cjs", packages: "external", write: false
});
const visual = { exports: {} };
new Function("module", "exports", "require", visualBundle.outputFiles[0].text)(
  visual, visual.exports, createRequire(import.meta.url)
);

function outcomes(questionId, visited = new Set()) {
  assert.ok(!visited.has(questionId), "question branches must not contain cycles");
  const question = quizQuestions[questionId];
  assert.ok(question, `unknown question: ${questionId}`);
  const nextVisited = new Set([...visited, questionId]);
  return question.options.flatMap((option) => {
    if (option.result) return [option.result];
    assert.equal(quizQuestions[option.next]?.category, question.category);
    return outcomes(option.next, nextVisited);
  });
}

test("every questionnaire outcome maps to a valid existing ID selection", () => {
  const choices = quizCategories.map((category) => {
    const results = outcomes(`${category}-1`);
    const allowed = categories.find(({ id }) => id === category).choices.map(([key]) => key);
    assert.deepEqual(new Set(results), new Set(allowed));
    return results;
  });
  for (const motivation of choices[0]) for (const interest of choices[1]) {
    for (const action of choices[2]) for (const quality of choices[3]) {
      assert.equal(validSelections({ motivation, interest, action, quality }), true);
    }
  }
});

test("answers follow the specified branches and preserve their result categories", () => {
  assert.equal(quizQuestions["motivation-1"].options[1].next, "motivation-b");
  assert.equal(quizQuestions["motivation-b"].options[1].result, "empathy");
  assert.equal(quizQuestions["interest-1"].options[1].result, "technology");
  assert.equal(quizQuestions["action-1"].options[2].next, "action-c");
  assert.equal(quizQuestions["action-c"].options[2].result, "structured");
  assert.equal(quizQuestions["quality-b"].options[1].result, "realization");
});

test("the result describes the selected answers and changes the flower for each category", () => {
  const picks = { motivation: "inquiry", interest: "technology", action: "intuitive", quality: "expression" };
  const result = describeQuizResults(picks);
  assert.deepEqual(result.map(({ label }) => label), ["探究", "仕組み・構造", "直感", "継続"]);
  assert.equal(result[2].answer, "もう手を動かしている");
  assert.throws(() => describeQuizResults({ ...picks, quality: "invalid" }), /Invalid quiz result/);

  const flower = (values) => renderToStaticMarkup(React.createElement(visual.exports.FlowerArtwork, { picks: values }));
  const original = flower(picks);
  for (const [category, value] of Object.entries({
    motivation: "creation", interest: "future", action: "structured", quality: "design"
  })) {
    assert.notEqual(flower({ ...picks, [category]: value }), original);
  }
});
