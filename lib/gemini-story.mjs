import { categories } from "./story-data.mjs";
import { studentCategories } from "./student-profiles.mjs";
import { countCharacters } from "./story.mjs";

const DEFAULT_MODEL = "gemini-2.5-flash";
const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_TEXT_LENGTH = 300;
const SECTION_KEYS = ["ki", "sho", "ten", "ketsu"];

function responseSchema(stage) {
  const properties = stage === "final" || stage === "second"
    ? {
      title: { type: "STRING" },
      sections: {
        type: "OBJECT",
        properties: Object.fromEntries(SECTION_KEYS.map((key) => [key, { type: "STRING" }])),
        required: SECTION_KEYS,
        propertyOrdering: SECTION_KEYS
      }
    }
    : stage === "opening"
      ? { title: { type: "STRING" }, text: { type: "STRING" } }
      : { text: { type: "STRING" } };
  return { type: "OBJECT", properties, required: Object.keys(properties), propertyOrdering: Object.keys(properties) };
}

export class GeminiStoryError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function jsonInstruction(stage) {
  const shape = stage === "final" || stage === "second"
    ? '{"title":"...","sections":{"ki":"...","sho":"...","ten":"...","ketsu":"..."}}'
    : stage === "opening" ? '{"title":"...","text":"..."}' : '{"text":"..."}';
  return `Return only valid JSON with this exact shape: ${shape}. Do not use Markdown fences or extra keys.`;
}

function systemInstruction() {
  return [
    "You write a Japanese short novel for a high-school exhibition.",
    "高校生が一度読んで理解できる自然な日本語で書く。難しい言葉、抽象的な比喩、長く入り組んだ文を避ける。",
    "ジャンルに合う具体的な場所と行動を描き、誰が何を望み、何に迷っているかが伝わる一つの物語にする。",
    "感動は、相手を理解できなかった気持ちや大切なものを失う不安が、発見と自分の選択を通して変わることで生む。",
    "感情の名前や教訓を説明する代わりに、表情、手の動き、短い会話、身近な物の変化で読者に感じさせる。",
    "ありきたりな台詞や定型表現に頼らず、その人物と場面にしかない具体的な細部を選ぶ。",
    "『感動した』『涙があふれた』だけで済ませず、突然の死、不幸の追加、夢オチ、説教で感動を作らない。",
    "Do not mention reception codes, QR codes, APIs, prompts, or the fact that software created the story.",
    "Do not invent public or famous real people. The provided student names and motifs are fictional.",
    "Do not use violent, sexual, hateful, or frightening content beyond mild suspense.",
    "Keep the story coherent and avoid repeating the same sentence structure."
  ].join("\n");
}

/**
 * @typedef {{name?: string, selections?: Record<string, string> | null, source?: {motif?: string}}} GeminiEncounter
 * @param {{apiKey?: string, model?: string, stage: 'opening' | 'encounter' | 'final' | 'second',
 * genre?: string, visitorName?: string, selections?: Record<string, string>, opening?: string,
 * draft?: string, student?: GeminiEncounter, encounters?: GeminiEncounter[], fallbackTitle?: string}} input
 */
export async function generateGeminiStory(input) {
  return generateGeminiStoryAttempt(input, false);
}

async function generateGeminiStoryAttempt({
  apiKey,
  model = DEFAULT_MODEL,
  stage,
  genre,
  visitorName,
  selections,
  opening,
  draft,
  student,
  encounters = [],
  fallbackTitle
}, retrying) {
  const key = apiKey?.trim();
  if (!key) throw new GeminiStoryError(503, "Gemini API key is not configured.");

  const describeSelections = (picks, options = categories) => options.flatMap(({ id, label, choices }) => {
    const choice = choices.find(([key]) => key === picks?.[id]);
    return choice ? [`${label}: ${choice[1]}`] : [];
  }).join("、");
  const selectionText = describeSelections(selections);
  const encounterText = encounters
    .map((item) => `${item.name}（${item.source?.motif ?? ""}；${describeSelections(item.selections)}）`)
    .join("、");
  // Earlier template drafts can contain the visitor's name. Keep it local even
  // when the saved draft, rather than a new template, is used as context.
  const anonymize = (text) => visitorName ? text.replaceAll(visitorName, "主人公") : text;
  const savedOpening = opening?.trim() ?? "";
  const anonymousOpening = anonymize(savedOpening);

  let task;
  if (stage === "opening") {
    task = [
      "Write the opening paragraph for a short Japanese novel.",
      "起: 具体的な場所と状況、主人公の切実な願いや相手とのすれ違いを示し、先が気になる小さな謎や違和感を置く。",
      "選ばれたジャンルと主人公の特徴に合わせ、後で別の意味を持ちうる身近な物や行動を一つ描く。",
      "Return 1 paragraph and 1 Japanese sentence only.",
      "The opening should be 30 to 90 Japanese characters.",
      "Choose a natural title of 8 to 24 Japanese characters."
    ].join("\n");
  } else if (stage === "encounter") {
    task = [
      "Write exactly one new sentence that continues the current novel.",
      "承: Current novel の具体的な出来事を受けて、主人公の願いを妨げる迷いやすれ違いを一歩進める。",
      "学生の行動やモチーフを手がかりに、相手や状況を別の見方で捉える可能性を示す。後の転換に備え、まだ結末を明かさない。",
      "Express the student's selected perspective through an action, not a list of profile labels. Avoid repeating the same encounter formula.",
      "Include the student's name and motif naturally.",
      "Write 25 to 100 Japanese characters in one sentence.",
      `Student name: ${student?.name?.replace(/\s/gu, "") ?? ""}`,
      `Student motif: ${student?.source?.motif ?? ""}`,
      `Student perspective: ${describeSelections(student?.selections) || "not specified"}`
    ].join("\n");
  } else if (stage === "second") {
    task = [
      "選ばれたジャンルに合う、起承転結のある独創的な日本語の掌編小説を一つ書く。",
      "来場者と学生の４つの特徴を、人物の行動や出来事のきっかけに自然に反映する。項目名を列挙しない。",
      "人物の行動を通して心が動く場面を描き、結末には余韻を残す。ありきたりな場面や決まった言い回しは避ける。",
      "ki、sho、ten、ketsu にそれぞれ起・承・転・結の本文を入れる。各項目は改行や見出しのない一段落とする。",
      "各段落は15〜24文字程度の短い一文にする。４段落を区切る改行６文字と句読点を含めた本文の合計は必ず140文字以内、目標は70〜100文字。",
      retrying ? "前回の本文は140文字を超えた。今回は各段落を20文字以内にして、必ず140文字以内に収める。" : "",
      "本文とは別に短い日本語の title を作る。名前やIDは書かない。",
      `Student choices: ${describeSelections(student?.selections, studentCategories) || "none"}`
    ].join("\n");
  } else {
    task = [
      "起承転結と感動のある、因果関係のつながった一つの完成した掌編小説を書く。出来事を並べるだけにしない。",
      "ki（起・導入）: ki は読者がすでに読んだ Saved opening そのものとし、一字も変えず追加もしない。人物、状況、願い、気になる細部の出発点にする。",
      "sho（承・展開）: Current novel の出来事を踏まえ、主人公が願いに向かって動き、迷いやすれ違いが深まる様子を具体的に描く。後の発見につながる手がかりを置く。",
      "ten（転・転換）: 起か承の手がかりを別の角度から見せ、相手の思いや状況についての主人公の理解が変わる、意外だが納得できる発見を描く。無関係な新事件だけで驚かせない。",
      "ketsu（結・結末）: その発見を受け、主人公が自分で選ぶ具体的な行動で冒頭の願いや関係に答える。前に出た物や行動を新しい意味で響かせ、説明しすぎず余韻を残す。",
      "感動（kandō）: 大切な人や物への思いが、戸惑いから理解、感謝、許し、または小さな勇気へと変わる過程を、行動と細部で感じさせる。幸福な結末を強制しない。",
      "意外さと感情の変化は、それまでに示した出来事に根拠を持たせる。偶然の救済、唐突な悲劇、最後の教訓の説明で片付けない。",
      "出会いが多い場合は、意味のある手がかりを一つか二つ選び直してつなぐ。全員の名前や項目を詰め込まない。出会いがない場合は、冒頭にある物や合図を発展させ、学生との出会いを捏造しない。",
      "Each of ki, sho, ten, ketsu must be one nonempty prose paragraph, without headings, lists, or internal line breaks.",
      "Aim for 200 to 280 Japanese characters total; the hard limit is 140 to 300, excluding whitespace and the title. Punctuation counts as characters.",
      "Keep the title natural and no longer than 24 Japanese characters.",
      "Choose a title whose meaning deepens after the ending; do not explain the moral in the title.",
      "Student clues: " + (encounterText || "none")
    ].join("\n");
  }

  const context = [
    systemInstruction(),
    `Genre: ${genre ?? ""}`,
    `Visitor identity: use the Japanese fiction name "主人公"; do not use or repeat a real visitor name`,
    `Visitor choices: ${selectionText || "none"}`,
    stage === "final" && savedOpening ? `Saved opening: ${anonymousOpening}` : "",
    draft ? `Current novel: ${anonymize(draft)}` : "",
    fallbackTitle ? `Fallback title: ${anonymize(fallbackTitle)}` : "",
    task,
    jsonInstruction(stage)
  ].filter(Boolean).join("\n\n");

  let response;
  try {
    response = await fetch(
      `${API_ROOT}/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction() }] },
          contents: [{ role: "user", parts: [{ text: context }] }],
          generationConfig: {
            temperature: stage === "second" ? 1 : 0.8,
            topP: 0.9,
            maxOutputTokens: stage === "final" || stage === "second" ? 2048 : 1024,
            responseMimeType: "application/json",
            responseSchema: responseSchema(stage)
          }
        }),
        signal: AbortSignal.timeout(25_000)
      }
    );
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    throw new GeminiStoryError(504, timeout ? "Gemini timed out." : "Gemini connection failed.");
  }

  if (!response.ok) {
    throw new GeminiStoryError(response.status, `Gemini returned HTTP ${response.status}.`);
  }

  const payload = await response.json().catch(() => null);
  const text = payload?.candidates?.[0]?.content?.parts
    ?.filter((part) => !part?.thought)
    .map((part) => part?.text)
    .filter((part) => typeof part === "string")
    .join("");
  if (!text) throw new GeminiStoryError(502, "Gemini returned no story text.");

  let result;
  try {
    result = JSON.parse(text.replace(/^```json\s*/i, "").replace(/\s*```$/i, ""));
  } catch {
    throw new GeminiStoryError(502, "Gemini returned invalid JSON.");
  }
  if (!result || typeof result !== "object") throw new GeminiStoryError(502, "Gemini story is missing.");
  let storyText;
  if (stage === "final" || stage === "second") {
    const sections = result.sections;
    if (!sections || typeof sections !== "object" || Object.keys(sections).length !== SECTION_KEYS.length ||
        SECTION_KEYS.some((key) => typeof sections[key] !== "string" || !sections[key].trim() ||
          /[\r\n]/u.test(sections[key].trim()) || /^(?:[起承転結][:：\s]|[（(][起承転結][）)])/u.test(sections[key].trim()))) {
      throw new GeminiStoryError(502, "Gemini must return four story paragraphs.");
    }
    const paragraphs = SECTION_KEYS.map((key) => sections[key].trim());
    if (stage === "final") {
      if (!savedOpening || paragraphs[0] !== anonymousOpening) {
        throw new GeminiStoryError(502, "Gemini changed the saved opening.");
      }
      // Restore the saved opening locally; the real name never leaves the server.
      paragraphs[0] = savedOpening;
    }
    storyText = paragraphs.join("\n\n");
    if (stage === "final" && countCharacters(storyText) < 140) throw new GeminiStoryError(502, "Gemini story is too short.");
    if (stage === "second" && [...storyText].length > 140) {
      if (!retrying) return generateGeminiStoryAttempt({
        apiKey, model, stage, genre, visitorName, selections, opening, draft, student, encounters, fallbackTitle
      }, true);
      throw new GeminiStoryError(502, "Gemini story is too long.");
    }
    if (stage === "second" && (typeof result.title !== "string" || !result.title.trim() ||
        [...result.title.trim()].length > 24 || /[\r\n]/u.test(result.title))) {
      throw new GeminiStoryError(502, "Gemini title is invalid.");
    }
  } else {
    if (typeof result.text !== "string" || !result.text.trim()) throw new GeminiStoryError(502, "Gemini text is missing.");
    storyText = result.text.trim();
  }
  if (countCharacters(storyText) > MAX_TEXT_LENGTH) {
    throw new GeminiStoryError(502, "Gemini text is too long.");
  }
  return {
    title: typeof result.title === "string" && result.title.trim() ? [...result.title.trim()].slice(0, 24).join("") : fallbackTitle,
    text: storyText
  };
}
