import { categories, validSelections } from "./story-data.mjs";
import { studentChoiceLabel, temporaryStudentSelections, validStoredStudentSelections } from "./student-profiles.mjs";

function label(category, value) {
  return categories.find((entry) => entry.id === category)?.choices.find(([id]) => id === value)?.[1] ?? "";
}

function studentLabel(category, value) {
  return studentChoiceLabel(category, value) || value || "";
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
  const ranked = students.filter((student) => (includeTemporary || !student.selectionsTemporary) && validStoredStudentSelections(student.selections))
    .map((student) => {
      const profile = /** @type {Record<string, string>} */ (student.selections);
      const affinity = Object.fromEntries(categories.map(({ id }) => [id, profile[id]]));
      const similar = categories.filter(({ id }) => selections[id] === affinity[id]);
      const different = categories.filter(({ id }) => selections[id] !== affinity[id]);
      // Prefer a balanced profile match, with about half of the visitor traits different.
      const targetDifferences = Math.ceil(categories.length / 2);
      const score = categories.length - Math.abs(different.length - targetDifferences);
      const contrast = different.slice(0, 2).map(({ id }) => {
        const visitorValue = label(id, selections[id]) || selections[id];
        const studentValue = studentLabel(id, profile[id]) || profile[id];
        return `「${visitorValue}」とは違う「${studentValue}」`;
      });
      const sharedText = similar.length
        ? `「${similar.slice(0, 2).map(({ label: categoryLabel }) => categoryLabel).join("」「")}」に共通点があり、`
        : "";
      const reason = contrast.length
        ? `${sharedText}${contrast.join("、")}という視点も持つ学生です。`
        : "あなたと4つのプロフィールが似ている学生です。";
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
  if (selected.length < 3) {
    const selectedCodes = new Set(selected.map(({ student }) => student.code));
    const remaining = shuffled(ranked.filter(({ student }) => !selectedCodes.has(student.code)), random);
    while (selected.length < 3 && remaining.length) {
      let bestScore = -Infinity;
      /** @type {number[]} */
      let bestIndexes = [];
      remaining.forEach(({ student, score }, index) => {
        const addsAction = selected.every(({ student: existing }) => existing.selections.action !== student.selections.action);
        const addsQuality = selected.every(({ student: existing }) => existing.selections.quality !== student.selections.quality);
        const fallbackScore = Number(addsAction) * 10 + Number(addsQuality) * 10 + score;
        if (fallbackScore > bestScore) {
          bestScore = fallbackScore;
          bestIndexes = [index];
        } else if (fallbackScore === bestScore) {
          bestIndexes.push(index);
        }
      });
      const chosenIndex = bestIndexes[Math.floor(random() * bestIndexes.length)];
      const [chosen] = remaining.splice(chosenIndex, 1);
      selected.push(chosen);
    }
  }
  return selected.map(({ student, reason }) => {
    const profileIntroduction = `「${studentLabel("motivation", student.selections.motivation)}」を原動力に、「${studentLabel("interest", student.selections.interest)}」への関心を「${studentLabel("action", student.selections.action)}」の姿勢で深め、「${studentLabel("quality", student.selections.quality)}」を持ち味として生かす学生です。`;
    return {
      studentCode: student.code, studentName: student.name, studentBooth: student.booth,
      selections: student.selections, temporary: student.selectionsTemporary === true, reason,
      profileIntroduction
    };
  });
}
