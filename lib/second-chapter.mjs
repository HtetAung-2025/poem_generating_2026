import { categories, validSelections } from "./story-data.mjs";
import { studentCategories, temporaryStudentSelections, validStudentSelections } from "./student-profiles.mjs";

const visitorActions = {
  reflect: "出来事を思い返した", instinct: "気になる方へ踏み出した",
  experiment: "自分から声をかけてみた", observe: "手元の小さな跡を見つめた"
};
const studentActions = {
  ideas: "見落とした場所を指さした", insight: "小さな変化に気づいた",
  design: "手がかりを一つずつ並べた", expression: "思いを言葉にした",
  realization: "最初の一歩を踏み出した", refinement: "小さな傷を丁寧に直した",
  coCreation: "一緒に確かめようと声をかけた", drive: "皆に声をかけて動き出した"
};
const studentAffinities = {
  motivation: { inquiry: "inquiry", expression: "curiosity", solution: "achievement", emotion: "care",
    change: "achievement", empathy: "care", creation: "curiosity", contribution: "care", aspiration: "achievement" },
  interest: { people: "people", aesthetics: "culture", society: "society", technology: "making",
    story: "culture", nature: "unknown", life: "people", future: "unknown" },
  action: { intuitive: "instinct", analytical: "reflect", observant: "observe", experimental: "experiment",
    dialogue: "experiment", structured: "reflect", editorial: "reflect", exploratory: "observe", active: "instinct" },
  quality: { ideas: "ideas", insight: "empathy", design: "organize", expression: "ideas",
    realization: "organize", refinement: "organize", coCreation: "involve", drive: "involve" }
};
const visitorMotivations = {
  curiosity: "気になって", inquiry: "確かめたくて",
  achievement: "やり遂げたくて", care: "誰かを思って"
};
function label(category, value) {
  return categories.find((entry) => entry.id === category)?.choices.find(([id]) => id === value)?.[1] ?? "";
}

function studentLabel(category, value) {
  return studentCategories.find((entry) => entry.id === category)?.choices.find(([id]) => id === value)?.[1] ?? "";
}

/** @param {{code: string, booth: string, name: string}} student */
export function temporaryStudent(student) {
  return {
    code: student.code, booth: student.booth, name: student.name,
    selections: temporaryStudentSelections(student.code), selectionsTemporary: true
  };
}

/** @template T
 * @param {T[]} items
 * @param {() => number} random
 * @returns {T[]}
 */
function shuffled(items, random) {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

/** @param {Record<string, string>} selections
 * @param {import("./visit-types").Student[]} students
 * @param {boolean} [includeTemporary]
 * @param {() => number} [random]
 */
export function secondChapterCandidates(selections, students, includeTemporary = false, random = Math.random) {
  if (!validSelections(selections)) {
    throw new Error("Invalid visitor selections.");
  }
  const ranked = students.filter((student) => (includeTemporary || !student.selectionsTemporary) && validStudentSelections(student.selections))
    .map((student) => {
      const profile = /** @type {Record<string, string>} */ (student.selections);
      const affinity = Object.fromEntries(categories.map(({ id }) => [id, studentAffinities[id][profile[id]]]));
      const shared = categories.filter(({ id }) => (id === "motivation" || id === "interest") && selections[id] === affinity[id]);
      const score = shared.length;
      const reason = shared.length
        ? `あなたの「${label(shared[0].id, selections[shared[0].id])}」と学生の「${studentCategories.find((entry) => entry.id === shared[0].id).choices.find(([id]) => id === profile[shared[0].id])[1]}」がつながります。`
        : `学生の「${studentCategories.find((entry) => entry.id === "quality").choices.find(([id]) => id === profile.quality)[1]}」という持ち味が物語を広げます。`;
      return { student: { ...student, selections: profile }, score, reason };
    });
  /** @type {Map<string, {score: number, candidates: typeof ranked}>} */
  const byPattern = new Map();
  for (const candidate of ranked) {
    const { action, quality } = candidate.student.selections;
    const key = `${action}\u0000${quality}`;
    const group = byPattern.get(key);
    if (!group || candidate.score > group.score) byPattern.set(key, { score: candidate.score, candidates: [candidate] });
    else if (candidate.score === group.score) group.candidates.push(candidate);
  }
  const patterns = Array.from(byPattern.values(), ({ candidates }) =>
    candidates[Math.floor(random() * candidates.length)]);
  let bestSize = 0;
  let bestScore = -1;
  /** @type {Array<Array<(typeof ranked)[number]>>} */
  const bestCombinations = [];
  function collectCombinations(start, selected, score) {
    if (selected.length > bestSize || (selected.length === bestSize && score > bestScore)) {
      bestSize = selected.length;
      bestScore = score;
      bestCombinations.length = 0;
    }
    if (selected.length === bestSize && score === bestScore && selected.length) {
      bestCombinations.push(selected.slice());
    }
    if (selected.length === 3) return;
    for (let index = start; index < patterns.length; index++) {
      const profile = patterns[index].student.selections;
      if (selected.some(({ student }) =>
        student.selections.action === profile.action || student.selections.quality === profile.quality)) continue;
      selected.push(patterns[index]);
      collectCombinations(index + 1, selected, score + patterns[index].score);
      selected.pop();
    }
  }
  collectCombinations(0, [], 0);
  const selected = bestCombinations.length
    ? shuffled(bestCombinations[Math.floor(random() * bestCombinations.length)], random)
    : [];
  return selected.map(({ student, reason }) => {
    const profileIntroduction = `「${studentLabel("motivation", student.selections.motivation)}」を原動力に、「${studentLabel("interest", student.selections.interest)}」への関心を「${studentLabel("action", student.selections.action)}」の姿勢で深め、「${studentLabel("quality", student.selections.quality)}」を持ち味として生かす学生です。`;
    const sections = [
      `${visitorMotivations[selections.motivation]}、主人公は文化祭の撤去票にない作品を見つけた。作者欄は空白だった。`,
      `${visitorActions[selections.action]}。${student.name}は${studentActions[student.selections.quality]}。裏には「事情を伏せたい」と書かれたメモがあった。`,
      "作者は作品ではなく、説明文に書かれた個人の事情を消したかった。主人公は名前を戻すべきか迷った。",
      "二人は作者の希望を確かめ、作品だけを展示することにした。翌朝、作者から短い礼が届いた。"
    ];
    return {
      studentCode: student.code, studentName: student.name, selections: student.selections, temporary: student.selectionsTemporary === true, reason,
      profileIntroduction,
      synopsis: `${sections[0]}${sections[1]}その先で、思いがけない発見が待っています。`,
      story: { title: "作者名のない展示", sections }
    };
  });
}
