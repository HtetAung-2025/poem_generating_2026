import { legacyProfileLabel } from "./illustration-prompt.mjs";

export const studentCategories = [
  { id: "motivation", label: "原動力", part: "上のかたち", icon: "spark", choices: [
    ["inquiry", "探究", "circle"], ["expression", "表現", "diamond"], ["emotion", "感動", "petals"],
    ["change", "変革", "circle"], ["empathy", "共感", "diamond"],
    ["creation", "創造", "hexagon"], ["contribution", "貢献", "petals"],
    ["aspiration", "憧れ", "circle"]
  ] },
  { id: "interest", label: "興味・関心", part: "真ん中のかたち", icon: "orbit", choices: [
    ["people", "人・気持ち", "half"], ["aesthetics", "形・美しさ", "block"],
     ["technology", "仕組み・構造", "trapezoid"],
    ["story", "背景・成り立ち", "wave"], ["future", "変化・可能性", "arch"]
  ] },
  { id: "action", label: "思考・行動パターン", part: "下のかたち", icon: "steps", choices: [
    ["intuitive", "直感", "triangle"], ["analytical", "分析", "slant"],
    ["observant", "慎重", "capsule"], 
    ["dialogue", "相談", "triangle"], ["structured", "計画", "slant"]
  ] },
  { id: "quality", label: "持ち味", part: "小さなしるし", icon: "asterisk", choices: [
    ["ideas", "挑戦", "spark"], ["insight", "柔軟", "star"],
    ["design", "誠実", "plus"], ["expression", "継続", "pinwheel"],
    ["realization", "共感", "spark"], ["refinement", "先導", "star"]
  ] }
];

export function validStudentSelections(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  return Object.keys(input).length === studentCategories.length &&
    studentCategories.every(({ id, choices }) => choices.some(([key]) => key === input[id]));
}

export function validStoredStudentSelections(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  return Object.keys(input).length === studentCategories.length &&
    studentCategories.every(({ id, choices }) =>
      choices.some(([key]) => key === input[id]) || Boolean(legacyProfileLabel(id, input[id])));
}

export function studentChoiceLabel(categoryId, value) {
  return studentCategories.find(({ id }) => id === categoryId)?.choices.find(([key]) => key === value)?.[1] ??
    legacyProfileLabel(categoryId, value) ?? "";
}

/** @param {string} code */
export function temporaryStudentSelections(code) {
  if (!/^K(?:0[1-9]|[1-5]\d|60)$/u.test(code)) throw new Error("Invalid student code.");
  const index = Number(code.slice(1)) - 1;
  return Object.fromEntries(studentCategories.map(({ id, choices }, category) =>
    [id, choices[(index * (category * 2 + 1) + Math.floor(index / choices.length)) % choices.length][0]]));
}
