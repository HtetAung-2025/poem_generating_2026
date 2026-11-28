export const studentCategories = [
  { id: "motivation", label: "原動力", part: "上のかたち", icon: "spark", choices: [
    ["inquiry", "探究", "circle"], ["expression", "表現", "diamond"],
    ["solution", "解決", "hexagon"], ["emotion", "感動", "petals"],
    ["change", "変革", "circle"], ["empathy", "共感", "diamond"],
    ["creation", "創造", "hexagon"], ["contribution", "貢献", "petals"],
    ["aspiration", "憧れ", "circle"]
  ] },
  { id: "interest", label: "興味・関心", part: "真ん中のかたち", icon: "orbit", choices: [
    ["people", "人・感情", "half"], ["aesthetics", "美・感性", "block"],
    ["society", "社会・文化", "arch"], ["technology", "技術・仕組み", "trapezoid"],
    ["story", "物語・世界観", "wave"], ["nature", "自然・生命", "half"],
    ["life", "暮らし・日常", "block"], ["future", "未来・可能性", "arch"]
  ] },
  { id: "action", label: "思考・行動パターン", part: "下のかたち", icon: "steps", choices: [
    ["intuitive", "直感型", "triangle"], ["analytical", "分析型", "slant"],
    ["observant", "観察型", "capsule"], ["experimental", "実験型", "pentagon"],
    ["dialogue", "対話型", "triangle"], ["structured", "構築型", "slant"],
    ["editorial", "編集型", "capsule"], ["exploratory", "探究型", "pentagon"],
    ["active", "行動型", "triangle"]
  ] },
  { id: "quality", label: "持ち味", part: "小さなしるし", icon: "asterisk", choices: [
    ["ideas", "発想", "spark"], ["insight", "洞察", "star"],
    ["design", "設計", "plus"], ["expression", "表現", "pinwheel"],
    ["realization", "実現", "spark"], ["refinement", "洗練", "star"],
    ["coCreation", "共創", "plus"], ["drive", "推進", "pinwheel"]
  ] }
];

export function validStudentSelections(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  return Object.keys(input).length === studentCategories.length &&
    studentCategories.every(({ id, choices }) => choices.some(([key]) => key === input[id]));
}

/** @param {string} code */
export function temporaryStudentSelections(code) {
  if (!/^K(?:0[1-9]|[1-5]\d|60)$/u.test(code)) throw new Error("Invalid student code.");
  const index = Number(code.slice(1)) - 1;
  return Object.fromEntries(studentCategories.map(({ id, choices }, category) =>
    [id, choices[(index * (category * 2 + 1) + Math.floor(index / choices.length)) % choices.length][0]]));
}
