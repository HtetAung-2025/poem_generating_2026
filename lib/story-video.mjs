import { categories, validSelections } from "./story-data.mjs";

const normalize = (text) => text.replace(/\s+/gu, "").trim();

function sentences(paragraph) {
  return paragraph.match(/[^。！？!?]+[。！？!?]*[」』”’"]*/gu)?.map((text) => text.trim()).filter(Boolean) ?? [];
}

const transformationClues = [
  "気づ", "気付", "変わ", "思い", "分か", "わか", "知った", "見えた",
  "初めて", "それでも", "可能性", "大切", "受け止", "信じ"
];

/**
 * @param {{story?: {body?: string}, original?: {body?: string}, encounters?: Array<{name?: string, source?: {motif?: string}}>} input
 */
export function extractStoryVideoSections({ story, original, encounters = [] }) {
  const paragraphs = typeof story?.body === "string"
    ? story.body.split(/\n+/u).map((text) => text.trim()).filter(Boolean)
    : [];
  const seen = new Set();
  const entries = paragraphs.flatMap(sentences).filter((text) => {
    const key = normalize(text);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((text, position) => ({ text, position }));
  // Completed manuscript wording wins over an earlier draft of the opening.
  const originalThoughts = entries[0]?.text
    ?? (typeof original?.body === "string" ? sentences(original.body)[0] : "") ?? "";
  const finalMessage = entries.length > 1 ? entries.at(-1).text : "";
  const middle = entries.slice(1, -1);
  const clues = encounters.flatMap(({ name, source }) => [name, source?.motif])
    .filter((clue) => typeof clue === "string" && clue.trim().length > 1);
  const encounterEntry = middle.find(({ text }, index) => index < middle.length - 1 &&
    clues.some((clue) => text.includes(clue))) ?? middle[0];
  const encounter = encounterEntry?.text ?? "";
  const remaining = middle.filter(({ position }) => position > (encounterEntry?.position ?? -1));
  const transformation = remaining
    .map((entry) => ({
      ...entry,
      score: transformationClues.reduce(
        (score, clue) => score + Number(entry.text.includes(clue)),
        0,
      ),
    }))
    .sort((left, right) => right.score - left.score || right.position - left.position)[0]
    ?.text ?? "";

  return { originalThoughts, encounter, transformation, finalMessage };
}

/** @param {import('./visit-types').VisitorVideoData} storyData */
export function buildVisitorVideoSections(storyData) {
  return extractStoryVideoSections({
    story: { body: storyData.novelText },
    original: { body: storyData.originalThought },
    encounters: storyData.studentInteractions.map(({ studentName, motif }) => ({
      name: studentName, source: { motif: motif ?? "" },
    })),
  });
}

/**
 * Keep excerpts readable in the 3/4/5/3-second scenes. Ellipses explicitly mark
 * abridged quotations; no new story text is generated for the video.
 * @param {{originalThoughts: string, encounter: string, transformation: string, finalMessage: string}} sections
 */
export function compactStoryVideoSections(sections) {
  const result = { originalThoughts: "", encounter: "", transformation: "", finalMessage: "" };
  const limits = { originalThoughts: 28, encounter: 36, transformation: 42, finalMessage: 28 };
  const seen = new Set();
  for (const key of Object.keys(result)) {
    const source = sections[key].trim();
    if (!source) continue;
    const characters = Array.from(source);
    const limit = limits[key];
    let options = [source];
    if (characters.length > limit) {
      const head = characters.slice(0, limit - 1).join("") + "…";
      const tail = "…" + characters.slice(-(limit - 1)).join("");
      const start = Math.floor((characters.length - limit + 2) / 2);
      const center = "…" + characters.slice(start, start + limit - 2).join("") + "…";
      options = key === "finalMessage" || key === "transformation" ? [tail, head, center] : [head, tail, center];
    }
    const excerpt = options.find((text) => !seen.has(normalize(text).replaceAll("…", "")));
    if (excerpt) {
      result[key] = excerpt;
      seen.add(normalize(excerpt).replaceAll("…", ""));
    }
  }
  return result;
}

function recordedPerspectives(student) {
  const perspectives = [];
  const studentId = typeof student?.code === "string" ? student.code : "";
  const studentName = typeof student?.name === "string" ? student.name : "";
  const presentation = typeof student?.presentation === "string" ? student.presentation.trim() : "";

  if (presentation) {
    perspectives.push({ studentId, studentName, text: presentation, source: "presentation" });
  }

  if (student?.selections && validSelections(student.selections)) {
    const choices = categories.flatMap(({ id, label, choices: options }) => {
      const selected = options.find(([key]) => key === student.selections[id]);
      return selected ? [`${label}: ${selected[1]}`] : [];
    });
    if (choices.length) {
      perspectives.push({
        studentId,
        studentName,
        text: choices.join(" / "),
        source: "profile selections",
      });
    }
  }

  return perspectives;
}

function interactionContribution(drafts, index) {
  const previous = drafts[index]?.story?.body;
  const current = drafts[index + 1]?.story?.body;
  if (typeof previous !== "string" || typeof current !== "string" || !current.startsWith(previous)) return "";
  return current.slice(previous.length).trim();
}

/**
 * @param {{visitorId: string, original?: {body?: string} | null,
 * drafts?: Array<{story: {body: string}}>, encounters?: Array<{code?: string, name?: string,
 * project?: string | null, presentation?: string, selections?: Record<string, string> | null,
 * source?: {motif?: string}}>, story: {title?: string, body?: string}, coverImage?: string | null}} input
 * @returns {import('./visit-types').VisitorVideoData}
 */
export function buildVisitorVideoData({
  visitorId,
  original,
  drafts = [],
  encounters = [],
  story,
  coverImage = null,
}) {
  const firstStory = drafts[0]?.story ?? original;
  const sections = extractStoryVideoSections({ story, original: firstStory, encounters });
  const studentInteractions = encounters.map((student, index) => ({
    studentId: typeof student?.code === "string" ? student.code : "",
    studentName: typeof student?.name === "string" ? student.name : "",
    project: typeof student?.project === "string" ? student.project : null,
    presentation: typeof student?.presentation === "string" ? student.presentation : null,
    motif: typeof student?.source?.motif === "string" ? student.source.motif : null,
    storyContribution: interactionContribution(drafts, index),
  }));

  return {
    visitorId,
    originalThought: typeof firstStory?.body === "string" ? firstStory.body.trim() : sections.originalThoughts,
    studentInteractions,
    encounteredPerspectives: encounters.flatMap(recordedPerspectives),
    emotionalChange: sections.transformation,
    novelTitle: typeof story?.title === "string" ? story.title : "",
    novelText: typeof story?.body === "string" ? story.body : "",
    finalMessage: sections.finalMessage,
    coverImage,
  };
}
