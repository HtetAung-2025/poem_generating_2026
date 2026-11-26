import assert from "node:assert/strict";
import test from "node:test";
import { naturalBookTitle, uniqueNaturalBookTitle } from "../lib/book-title.mjs";

test("the same story family can produce a stable natural title", () => {
  const selections = { motivation: "curiosity", interest: "making", action: "experiment", quality: "organize" };
  const title = naturalBookTitle("magical", "遥", selections, "ABCDE12345");
  assert.equal(typeof title, "string");
  assert.doesNotMatch(title, /[＃#]?\d{3,}/u);
});

test("a repeated title becomes a natural, visible-title variation", () => {
  const base = "朝は、ふたりの影を連れてくる。";
  const selections = { motivation: "care", interest: "people", action: "reflect", quality: "empathy" };
  const encounter = [{ source: { motif: "夜明けに開く窓" } }];
  const unique = uniqueNaturalBookTitle(base, [base], "遥", selections, encounter);
  assert.notEqual(unique, base);
  assert.match(unique, /夜明けに開く窓|朝|扉|灯り|記憑/u);
});

test("different existing titles are left unchanged", () => {
  assert.equal(
    uniqueNaturalBookTitle("朝の扉。", ["別の物語。"], "遥", {}, []),
    "朝の扉。"
  );
});
