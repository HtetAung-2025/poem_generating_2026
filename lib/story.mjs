import { categories, validSelections } from "./story-data.mjs";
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
  care: "誰かを思う気持ちで",
  inquiry: "意味を探る気持ちで",
  expression: "内面を形にしたい気持ちで",
  solution: "困りごとをなくしたい気持ちで",
  emotion: "心を動かしたい気持ちで",
  change: "当たり前を変えたい気持ちで",
  empathy: "想いを分かち合いたい気持ちで",
  creation: "新しいものを生み出したい気持ちで",
  contribution: "誰かの役に立ちたい気持ちで",
  aspiration: "理想に近づきたい気持ちで"
};
const interestFocus = {
  people: "人の気配",
  making: "ものの仕組み",
  culture: "文化の痕跡",
  society: "町の変化",
  unknown: "未知の空白",
  aesthetics: "美しさの手触り",
  technology: "ものの仕組み",
  story: "背景にある物語",
  nature: "自然の気配",
  life: "暮らしの営み",
  future: "これからの可能性"
};
const actionContext = {
  reflect: "考えを巡らせ",
  instinct: "直感を頼りにし",
  experiment: "試しながら",
  observe: "細部を観察し",
  intuitive: "ひらめきを頼りにし",
  analytical: "情報を論理で整理し",
  observant: "小さな違いに気づき",
  experimental: "まず試して発見を重ね",
  dialogue: "人との会話から考えを深め",
  structured: "計画を組み立て",
  editorial: "手元の要素を組み合わせ",
  exploratory: "納得するまで掘り下げ",
  active: "考えるより先に動き"
};
const qualityContext = {
  empathy: "人の気持ちをくみ取り",
  ideas: "新しい可能性を思い描き",
  organize: "手がかりを整理し",
  involve: "周囲に声をかけ",
  insight: "隠れた本質に気づき",
  design: "道筋を描き",
  expression: "想いを伝わる形にし",
  realization: "考えを具体的に形にし",
  refinement: "完成度を高め",
  coCreation: "人の力を引き出し",
  drive: "周囲を動かし"
};
const unclassifiedTitles = [
  "作者名のない展示", "撤去期限のあと", "説明文を書き直す", "空白の作者欄",
  "匿名の投書", "展示係の判断", "残すものを選ぶ", "三十分の話し合い",
  "最後の展示当番", "名前を伏せた理由", "記録に残す言葉", "貼り替えられた説明",
  "返却された作品", "一枚だけの申請書", "会場係のメモ", "消された署名",
  "二つの説明文", "作者に聞く", "閉会前の相談", "出展を取り下げる日",
  "作品を守らない選択", "名前を出さない展示", "残せなかったもの", "記録の訂正",
  "投書の差出人", "決め直した展示", "取り下げの理由", "作者の言葉で",
  "撤去の手を止めて", "展示記録の余白", "誰のための説明か", "話し合いのあと"
];
const cakePlot = {
  opening: "{name}は町のケーキコンテストで、ぶどうを使った新作ケーキを作ろうと思いついた。",
  firstTitle: "ぶどうの特別なケーキ"
};
const cakeTitles = [
  "ぶどうの特別なケーキ", "二人で決めた甘さ", "ひと口ずつ確かめて",
  "町のケーキコンテスト", "最後の試作", "ぶどうを生かす方法",
  "失敗から見つけた味", "二人だけのレシピ"
];
const protagonistApproaches = {
  reflect: "味の組み合わせを考えてから材料を集め",
  instinct: "思いつくまま材料を集めて勢いよく作り始め",
  experiment: "材料を集めるとすぐに試作を始め",
  observe: "ぶどうの色や香りを確かめてから作り始め",
  intuitive: "ひらめきで作り始め",
  analytical: "味を整理して作り始め",
  observant: "香りを確かめて作り始め",
  experimental: "すぐ試作を始め",
  dialogue: "相談しながら作り始め",
  structured: "手順を組んで作り始め",
  editorial: "材料を組み合わせ始め",
  exploratory: "特徴を調べて作り始め",
  active: "すぐ作り始め"
};
const studentMethods = {
  intuitive: "一口目で感じた味を頼りにし",
  analytical: "材料の分量を記録しながら味を比べ",
  observant: "クリームと生地の違いを見比べ",
  experimental: "材料を一つずつ変えて味見し",
  dialogue: "二人で感じた味の違いを話し合い",
  structured: "材料の順番と分量を整理して",
  editorial: "試作ごとの違いをメモにまとめ",
  exploratory: "ぶどうの切り方や焼き方を変えて試し",
  active: "小さな試作品をすぐに作って比べ"
};
const studentStrengths = {
  ideas: "別の組み合わせを考え",
  insight: "甘さがぶどうの酸味を隠すと気づき",
  design: "二人が比べやすい順番を考え",
  expression: "感じた違いを言葉にして",
  realization: "試作の手順を小さく分け",
  refinement: "一度に変える分量を少しにし",
  coCreation: "主人公にも一口ずつ感想を聞き",
  drive: "主人公を誘って次の試作を続け",
  empathy: "失敗を責めずに一緒に考え"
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
  return categories.map(({ id, choices }) =>
    compact[id][selections[id]] ?? choices.find(([key]) => key === selections[id])?.[1]);
}

function edition(title, paragraphs, videoLines, accent) {
  const body = paragraphs.filter(Boolean).join("\n\n");
  return { title, body, videoLines, accent, count: countCharacters(body) };
}

function unclassifiedTitle(visitorCode, selections, encounters) {
  const seed = [visitorCode, ...Object.values(selections), ...encounters.map(({ code }) => code).sort()].join("|");
  let hash = 0;
  for (const character of seed) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  return unclassifiedTitles[hash % unclassifiedTitles.length];
}

function cakeTitle(visitorCode, selections, encounters) {
  const seed = [visitorCode, ...Object.values(selections), ...encounters.map(({ code }) => code).sort()].join("|");
  let hash = 0;
  for (const character of seed) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  return cakeTitles[hash % cakeTitles.length];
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

export function appendDraft(previous, encounters, student, unclassified = false) {
  const kinds = new Set(encounters.map(({ source }) => source.kind));
  const sentence = unclassified
    ? `${person(student)}が持参した「${student.source.motif}」の記録を見せると、撤去票の受付番号と一致した。`
    : encounterSentences[student.source.kind]?.(student, kinds) ??
      `${person(student)}が見せてくれた${student.source.motif}の記録を重ねると、戸口に残った合図の向きが変わった。`;
  const next = studentPerspective(student) + sentence;
  const accent = ["sign", "rain", "window"].includes(student.source.kind) ? student.source.kind : previous.accent;
  return edition(previous.title, [previous.body, next], [], accent);
}

function appendCakeDraft(previous, student) {
  const name = person(student);
  const method = studentMethods[student.selections?.action] ?? "一口ずつ味見し";
  const strength = studentStrengths[student.selections?.quality] ?? "クリームの甘さと生地の厚さを確かめ";
  return edition(previous.title, [
    previous.body,
    `${name}は試作品を味見し、${method}、${strength}、二人で次の配合を決めた。`
  ], [], previous.accent);
}

export function prepareDrafts(original, encounters, visitorName) {
  let story = firstDraft(original, visitorName);
  const drafts = [{ number: 1, story }];
  for (const [index, student] of encounters.entries()) {
    story = original.scene.version === 5
      ? appendCakeDraft(story, student)
      : appendDraft(story, encounters.slice(0, index), student, original.scene.version === 4);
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
  const title = scene.version === 4
    ? unclassifiedTitle(visitorCode, scene.selections ?? {}, ordered)
    : naturalBookTitle(scene.genre?.id, visitorName, scene.selections ?? {}, visitorCode, encounters)
      ?? scene.plot.titles[scene.titleIndex];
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

function finishUnclassified(original, encounters, visitorName, visitorCode) {
  const scene = original.scene;
  const opening = openingFor(original, visitorName);
  const ordered = [...encounters].sort((a, b) => a.code.localeCompare(b.code)).slice(0, 3);
  const clue = ordered.length
    ? `${ordered.map((student) => `${person(student)}の「${student.source.motif}」`).join("と")}の記録を照合すると、投書の受付番号が撤去申請と一致した。`
    : "展示記録を調べると、投書の受付番号が作者の撤去申請と一致した。";
  const selectedStudent = ordered.find((student) => validSelections(student.selections));
  const profileContext = selectedStudent
    ? `「${selectedLabels(selectedStudent).join("・")}」の視点を借り、`
    : "";
  const details = [
    profileContext + scene.observation + scene.motive,
    profileContext + scene.motive,
    profileContext,
    scene.observation + scene.motive,
    scene.motive,
    ""
  ];
  const title = unclassifiedTitle(visitorCode, scene.selections ?? {}, ordered);
  const cues = [opening, scene.plot.discovery.split(/(?<=。)/u)[0], scene.ending];
  for (const detail of details) {
    const story = edition(title, [
      opening,
      clue + detail + scene.action,
      scene.plot.discovery + scene.quality,
      scene.choice + scene.ending
    ], cues, "original");
    if (story.count >= 140 && story.count <= 300) return story;
  }
  throw new RangeError("Final manuscript is outside 140–300 characters.");
}

function finishCake(original, encounters, visitorName, visitorCode) {
  const scene = original.scene;
  const visitor = scene.name ?? visitorName ?? "来場者";
  const student = encounters[0];
  const studentName = student ? person(student) : "学生";
  const action = studentMethods[student?.selections?.action] ?? "一口ずつ味見し";
  const strength = studentStrengths[student?.selections?.quality] ?? "失敗を責めずに一緒に考え";
  const approach = protagonistApproaches[scene.selections?.action] ?? "材料を集めて作り始め";
  const opening = named(cakePlot.opening, visitor);
  const title = cakeTitle(visitorCode, scene.selections ?? {}, encounters);
  const paragraphs = [
    opening,
    `${visitor}は${approach}、ぶどう入りの生地にクリームを重ねた。ところが甘さが勝ち、生地も重かった。`,
    `${studentName}は${action}、${strength}、甘さと生地の厚さを調整。二人は一口ずつ確かめた。`,
    "試作を重ね、ぶどうに合うケーキが完成。審査員の拍手に、二人は笑顔を交わした。"
  ];
  const story = edition(title, paragraphs, [paragraphs[0], paragraphs[2], paragraphs[3]], "original");
  if (story.count < 140 || story.count > 200) {
    throw new RangeError("Final manuscript is outside 140–200 characters.");
  }
  return story;
}

export function createOriginal(selections, name = "来場者", visitorCode = "") {
  const plot = cakePlot;
  const title = cakeTitle(visitorCode, selections, []);
  const scene = {
    version: 5, plot, titleIndex: 0, name, selections,
    opening: named(plot.opening, name)
  };
  return { ...edition(title || plot.firstTitle, [scene.opening], [], "original"), scene };
}

export function compose(original, encounters, {
  final = false, visitorName = "来場者", visitorCode = ""
} = {}) {
  if (!final) return prepareDrafts(original, encounters, visitorName).at(-1).story;
  if (original.scene.version === 5) return finishCake(original, encounters, visitorName, visitorCode);
  if (original.scene.version === 4) return finishUnclassified(original, encounters, visitorName, visitorCode);
  if (!original.scene.genre) return composeLegacy(original, encounters, { final: true });
  return finish(original, encounters, visitorName, visitorCode);
}
