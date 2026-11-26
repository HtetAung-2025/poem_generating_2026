import { categories } from "./story-data.mjs";
import { countCharacters } from "./story.mjs";

const DEFAULT_MODEL = "gemini-2.5-flash";
const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_TEXT_LENGTH = 300;
const SECTION_KEYS = ["ki", "sho", "ten", "ketsu"];

function responseSchema(stage) {
  const properties = stage === "final"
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
  const shape = stage === "final"
    ? '{"title":"...","sections":{"ki":"...","sho":"...","ten":"...","ketsu":"..."}}'
    : stage === "opening" ? '{"title":"...","text":"..."}' : '{"text":"..."}';
  return `Return only valid JSON with this exact shape: ${shape}. Do not use Markdown fences or extra keys.`;
}

function systemInstruction() {
  return [
    "You write a Japanese short novel for a high-school exhibition.",
    "Use natural Japanese that a high-school student can understand.",
    "Keep one clear viewpoint, one setting, and one dramatic link at a time.",
    "感動は、主人公の切実な願い、他者への思い込みの変化、自分で選んだ小さな行動から生む。",
    "感情を説明するより、手の動き、声の間、物の手触り、短い会話で見せる。",
    "伏線となる身近な物や合図を置き、最後にその意味を変えて回収する。ジャンルの個性は保つ。",
    "『感動した』『涙があふれた』だけで済ませず、突然の死、不幸の追加、夢オチ、説教で感動を作らない。",
    "Do not mention reception codes, QR codes, APIs, prompts, or the fact that software created the story.",
    "Do not invent public or famous real people. The provided student names and motifs are fictional.",
    "Do not use violent, sexual, hateful, or frightening content beyond mild suspense.",
    "Keep the story coherent and avoid repeating the same sentence structure."
  ].join("\n");
}

/**
 * @typedef {{name?: string, selections?: Record<string, string> | null, source?: {motif?: string}}} GeminiEncounter
 * @param {{apiKey?: string, model?: string, stage: 'opening' | 'encounter' | 'final',
 * genre?: string, visitorName?: string, selections?: Record<string, string>, opening?: string,
 * draft?: string, student?: GeminiEncounter, encounters?: GeminiEncounter[], fallbackTitle?: string}} input
 */
export async function generateGeminiStory({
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
}) {
  const key = apiKey?.trim();
  if (!key) throw new GeminiStoryError(503, "Gemini API key is not configured.");

  const describeSelections = (picks) => categories.flatMap(({ id, label, choices }) => {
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
      "起: establish a concrete place, an unspoken personal wish or strained relationship, and one intriguing detail.",
      "Let a familiar object or small gesture hint at what the protagonist fears losing; leave room for its meaning to change later.",
      "Return 1 paragraph and 1 Japanese sentence only.",
      "The opening should be 30 to 90 Japanese characters.",
      "Choose a natural title of 8 to 24 Japanese characters."
    ].join("\n");
  } else if (stage === "encounter") {
    task = [
      "Write exactly one new sentence that continues the current novel.",
      "承: build on a specific detail from the current draft; the new clue must change what the protagonist can do or believes about someone.",
      "Introduce a small obstacle, a revealing gesture, or a contrast that prepares a later turn; do not resolve the story yet.",
      "Express the student's selected perspective through an action, not a list of profile labels. Avoid repeating the same encounter formula.",
      "Include the student's name and motif naturally.",
      "Write 25 to 100 Japanese characters in one sentence.",
      `Student name: ${student?.name ?? ""}`,
      `Student motif: ${student?.source?.motif ?? ""}`,
      `Student perspective: ${describeSelections(student?.selections) || "not specified"}`
    ].join("\n");
  } else {
    task = [
      "起承転結と感動のある、一つの完成した掌編小説を書く。各段階を別々の出来事の羅列にしない。",
      "ki（起）: Saved opening を一字も変えずに入れる。ここにある願い、関係、物や合図を物語の軸にする。",
      "sho（承）: 読者がすでに読んだ Current novel の出来事を引き継ぐ。出会いの手がかりが行動を進め、願いを阻む迷いやすれ違いを具体的にする。",
      "ten（転）: 起か承の物・合図・行動を伏線に、相手の意図や主人公の思い込みが覆る発見を一つ描く。単なる新事件や『実は』だけに頼らない。",
      "ketsu（結）: 発見を受けて主人公が自分で選ぶ小さな行動で、冒頭の願いや関係に答える。冒頭の物や合図を別の意味で響かせ、余韻を残す。",
      "感動: 孤独・ためらい・後悔などが、出会いを通じて理解・感謝・一歩踏み出す勇気に変わる過程を描く。必ず幸せな結末にせず、ジャンルに合う静かな余韻でもよい。",
      "誰かの優しさや犠牲は前の段落の具体的な描写で裏付ける。偶然の救済、唐突な悲劇、最後の教訓の説明で片付けない。",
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
    savedOpening ? `Saved opening: ${anonymousOpening}` : "",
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
            temperature: 0.8,
            topP: 0.9,
            maxOutputTokens: stage === "final" ? 2048 : 1024,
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
  if (stage === "final") {
    const sections = result.sections;
    if (!sections || typeof sections !== "object" || Object.keys(sections).length !== SECTION_KEYS.length ||
        SECTION_KEYS.some((key) => typeof sections[key] !== "string" || !sections[key].trim() ||
          /[\r\n]/u.test(sections[key].trim()) || /^(?:[起承転結][:：\s]|[（(][起承転結][）)])/u.test(sections[key].trim()))) {
      throw new GeminiStoryError(502, "Gemini must return four story paragraphs.");
    }
    const paragraphs = SECTION_KEYS.map((key) => sections[key].trim());
    if (!savedOpening || paragraphs[0] !== anonymousOpening) {
      throw new GeminiStoryError(502, "Gemini changed the saved opening.");
    }
    // Restore the saved opening locally; the real name never leaves the server.
    paragraphs[0] = savedOpening;
    storyText = paragraphs.join("\n\n");
    if (countCharacters(storyText) < 140) throw new GeminiStoryError(502, "Gemini story is too short.");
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
