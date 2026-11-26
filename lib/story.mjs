import { actions, categories, genreFor, interests, motives, qualities, validSelections } from "./story-data.mjs";
import { plots } from "./plots.mjs";
import { composeLegacy } from "./legacy-story.mjs";
import { naturalBookTitle } from "./book-title.mjs";

export const countCharacters = (text) => [...text.replace(/\s/gu, "")].length;
const named = (sentence, name) => sentence.replaceAll("{name}", () => name);
const person = (student) => student.name.replace(/\s/gu, "");
const motivationContext = {
  curiosity: "先を見届けたい気持ちで",
  inquiry: "意味を探る気持ちで",
  achievement: "最後までやり遂げる思いで",
  care: "誰かを思う気持ちで"
};
const interestFocus = {
  people: "人の気配",
  making: "ものの仕組み",
  culture: "文化の痕跡",
  society: "町の変化",
  unknown: "未知の空白"
};
const actionContext = {
  reflect: "考えを巡らせ",
  instinct: "直感を頼りにし",
  experiment: "試しながら",
  observe: "細部を観察し"
};
const qualityContext = {
  empathy: "人の気持ちをくみ取り",
  ideas: "新しい可能性を思い描き",
  organize: "手がかりを整理し",
  involve: "周囲に声をかけ"
};

function studentPerspective(student) {
  const selections = student.selections;
  if (!validSelections(selections)) return "";
  return `${motivationContext[selections.motivation]}、${interestFocus[selections.interest]}に目を向け、` +
    `${actionContext[selections.action]}、${qualityContext[selections.quality]}、`;
}

function selectedLabels(student) {
  const selections = student.selections;
  const compact = {
    motivation: { curiosity: "好奇心", inquiry: "探究心", achievement: "達成感", care: "思いやり" },
    interest: { people: "人", making: "もの", culture: "文化", society: "社会", unknown: "未知" },
    action: { reflect: "熟考", instinct: "直感", experiment: "試行", observe: "観察" },
    quality: { empathy: "共感", ideas: "発想", organize: "整理", involve: "協力" }
  };
  return categories.map(({ id }) => compact[id][selections[id]]);
}

function edition(title, paragraphs, videoLines, accent) {
  const body = paragraphs.filter(Boolean).join("\n\n");
  return { title, body, videoLines, accent, count: countCharacters(body) };
}

const encounterSentences = {
  sign(student, previous) {
    const { motif, detail } = student.source;
    const mark = `${person(student)}が見つけた${motif}の${detail.mark}`;
    if (previous.has("rain")) return `${mark}が、さっきの二拍に合わせて明滅し、裏口の鍵穴を照らした。`;
    if (previous.has("window")) return `光の先で${mark}が灯り、閉じたままだと思っていた裏口が浮かび上がった。`;
    return `${mark}は、表からは見えない裏口だけを照らしていた。`;
  },
  rain(student, previous) {
    const { motif, detail } = student.source;
    const pause = `${person(student)}が耳を澄ますと、${motif}が${detail.beat}途切れるたび`;
    if (previous.has("sign")) return `${pause}、看板の一文字が明滅して、戸の奥から同じ間隔で返事があった。`;
    if (previous.has("window")) return `${pause}、窓を横切った影が戸口の前で立ち止まった。`;
    return `${pause}、戸の奥から${detail.response}が返ってきた。`;
  },
  window(student, previous) {
    const { motif, detail } = student.source;
    const beam = `${person(student)}が指した${motif}から${detail.beam}が伸び`;
    if (previous.has("rain")) return `${beam}、さっきの二拍に返事をするように、戸口に立つ誰かが手を上げた。`;
    if (previous.has("sign")) return `${beam}、看板の灯りが届かなかった戸の向こうで、誰かの影が動いた。`;
    return `${beam}、誰もいないと思っていた戸口に、人の影が立った。`;
  }
};

function openingFor(original, visitorName) {
  const scene = original.scene;
  // Earlier saved visits keep their setting and show the new opening too.
  const text = plots[scene.genre?.id]?.opening;
  return scene.opening || (text ? named(text, scene.name ?? visitorName ?? "来場者") : original.body.split("。", 1)[0] + "。");
}

export function firstDraft(original, visitorName) {
  return edition(original.title, [openingFor(original, visitorName)], [], "original");
}

export function appendDraft(previous, encounters, student) {
  const kinds = new Set(encounters.map(({ source }) => source.kind));
  const sentence = encounterSentences[student.source.kind]?.(student, kinds) ??
    `${person(student)}が見せてくれた${student.source.motif}の記録を重ねると、戸口に残った合図の向きが変わった。`;
  const next = studentPerspective(student) + sentence;
  const accent = ["sign", "rain", "window"].includes(student.source.kind) ? student.source.kind : previous.accent;
  return edition(previous.title, [previous.body, next], [], accent);
}

export function prepareDrafts(original, encounters, visitorName) {
  let story = firstDraft(original, visitorName);
  const drafts = [{ number: 1, story }];
  for (const [index, student] of encounters.entries()) {
    story = appendDraft(story, encounters.slice(0, index), student);
    drafts.push({ number: index + 2, story });
  }
  return drafts;
}

const joinedClues = {
  "rain+sign": ({ rain, sign }) =>
    `${person(rain)}が聞いた${rain.source.motif}の${rain.source.detail.beat}のすきに、${person(sign)}が見つけた${sign.source.motif}の${sign.source.detail.mark}が明滅し、裏口を照らした。`,
  "rain+window": ({ rain, window }) =>
    `${person(rain)}が${rain.source.motif}の${rain.source.detail.beat}の間に戸の音を聞くと、${person(window)}が指した${window.source.motif}から${window.source.detail.beam}が同じ戸口へ届いた。`,
  "sign+window": ({ sign, window }) =>
    `${person(sign)}が見つけた${sign.source.motif}の${sign.source.detail.mark}が消えると、${person(window)}が指した${window.source.motif}から${window.source.detail.beam}が同じ戸口を照らした。`,
  "rain+sign+window": ({ rain, sign, window }) =>
    `${person(rain)}が聞いた${rain.source.motif}の${rain.source.detail.beat}に、${person(sign)}の${sign.source.motif}が明滅した。${person(window)}が指した${window.source.motif}から、同じ戸口へ${window.source.detail.beam}が伸びた。`
};

function finish(original, encounters, visitorName, visitorCode) {
  const scene = original.scene;
  const opening = openingFor(original, visitorName);
  const discovery = scene.plot.discovery;
  // The final length is independent of how many sentences have accumulated.
  // Preserve the opening and ending, then fit the connected clues and details.
  const ordered = [...encounters].sort((a, b) => a.code.localeCompare(b.code));
  const sources = Object.fromEntries(ordered.map((student) => [student.source.kind, student]));
  const kinds = Object.keys(sources).sort();
  const rich = kinds.length === ordered.length && (kinds.length > 1
    ? joinedClues[kinds.join("+")]?.(sources)
    : encounterSentences[kinds[0]]?.(sources[kinds[0]], new Set()));
  const namedClues = ordered.length ?
    `${ordered.map((student) => `${person(student)}の${student.source.motif}`).join("と")}をたどると、同じ戸口が見えた。` : "";
  const motifs = [...new Set(ordered.map(({ source }) => source.motif))].sort();
  const groupedClues = motifs.length ?
    `${motifs.join("や")}の手がかりを重ねると、同じ戸口が見えた。` : "";
  const sharedClue = ordered.length ? "みんなが見つけた合図をつないで、戸口を見つけた。" : "";
  const selectedStudent = ordered.find((student) => validSelections(student.selections));
  const profileContext = selectedStudent
    ? `「${selectedLabels(selectedStudent).join("・")}」の視点を借り、`
    : "";
  const clues = [...new Set([rich, namedClues, groupedClues, sharedClue].filter((text) => typeof text === "string"))];
  const cues = [opening, discovery.split(/(?<=。)/u)[0], scene.ending];
  const title = naturalBookTitle(
    scene.genre?.id, visitorName, scene.selections ?? {}, visitorCode, encounters
  ) ?? scene.plot.titles[scene.titleIndex];
  const accent = ["window", "rain", "sign"].find((kind) => sources[kind]) ?? "original";
  const details = profileContext
    ? [
      `${profileContext}${scene.observation}${scene.motive}`, `${profileContext}${scene.motive}`, profileContext,
      scene.observation + scene.motive, scene.motive, ""
    ]
    : [scene.observation + scene.motive, scene.motive, ""];

  for (const clue of clues) {
    for (const detail of details) {
      const story = edition(title, [
        opening,
        clue + detail + scene.action,
        scene.quality + discovery,
        scene.choice + scene.ending
      ], cues, accent);
      if (story.count >= 140 && story.count <= 300) return story;
    }
  }
  throw new RangeError("Final manuscript is outside 140–300 characters.");
}

export function createOriginal(selections, name = "来場者", visitorCode = "") {
  const genre = genreFor(selections);
  const plot = plots[genre.id];
  const selectedTitle = naturalBookTitle(genre.id, name, selections, visitorCode);
  const titleIndex = plot.titles.indexOf(selectedTitle);
  const scene = {
    version: 3, genre, plot, titleIndex, name, selections,
    opening: named(plot.opening, name),
    observation: interests[selections.interest],
    motive: motives[selections.motivation],
    action: actions[selections.action],
    quality: qualities[selections.quality],
    choice: named(plot.choice, name),
    ending: plot.ending
  };
  return { ...edition(selectedTitle ?? plot.firstTitle, [scene.opening], [], "original"), scene };
}

export function compose(original, encounters, {
  final = false, visitorName = "来場者", visitorCode = ""
} = {}) {
  if (!final) return prepareDrafts(original, encounters, visitorName).at(-1).story;
  if (!original.scene.genre) return composeLegacy(original, encounters, { final: true });
  return finish(original, encounters, visitorName, visitorCode);
}
