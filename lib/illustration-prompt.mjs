const PROFILE_LABELS = {
  motivation: { curiosity: "好奇心", inquiry: "探究心", achievement: "達成感", care: "誰かを思う気持ち",
    expression: "表現", solution: "解決", emotion: "感動", change: "変革", empathy: "共感",
    creation: "創造", contribution: "貢献", aspiration: "憧れ" },
  interest: { people: "人", making: "ものづくり", culture: "文化", society: "社会", unknown: "未知のこと",
    aesthetics: "美・感性", technology: "技術・仕組み", story: "物語・世界観", nature: "自然・生命",
    life: "暮らし・日常", future: "未来・可能性" },
  action: { reflect: "深く考える", instinct: "直感で動く", experiment: "試してみる", observe: "じっくり観察する",
    intuitive: "直感型", analytical: "分析型", observant: "観察型", experimental: "実験型",
    dialogue: "対話型", structured: "構築型", editorial: "編集型", exploratory: "探究型", active: "行動型" },
  quality: { empathy: "人の気持ちに気づく", ideas: "発想を広げる", organize: "物事を整理する", involve: "周囲を巻き込む",
    insight: "洞察", design: "設計", expression: "表現", realization: "実現", refinement: "洗練",
    coCreation: "共創", drive: "推進" }
};

export function legacyProfileLabel(category, choice) {
  return PROFILE_LABELS[category]?.[choice];
}

export function buildIllustrationPrompt({ body, selections, visitorName, studentNames, sceneLines }) {
  const traits = Object.entries(selections).map(([category, choice]) =>
    PROFILE_LABELS[category]?.[choice]).filter((label) => Boolean(label));
  const names = [visitorName, ...studentNames].filter((name) => typeof name === "string" && name.trim());
  const anonymize = (text) => names.reduce((result, name) => result.replaceAll(name, "主人公"), text)
    .replace(/\bK\d{2}\b/g, "登場人物")
    .replace(/\b[A-HJ-NP-Z2-9]{10}\b/g, "登場人物");
  const artworkOnly = [
    "Create one full-bleed anime scene illustration. Artwork only, with no typography.",
    "Do not draw a book cover, poster, title page, advertisement, border, or printed page layout.",
    "Absolutely no writing: no Japanese kanji, kana, Chinese characters, letters, numbers, pseudo-text, captions, labels, logos, signatures, or watermarks anywhere.",
    "Books and signs must be blank and unlettered. The website adds all titles separately using a real Japanese font.",
    "Grounded, contemporary, character-focused composition with fictional characters only.",
    "Avoid genre-specific visual shorthand and decorative landscapes. Center the scene on the characters' interaction and a story-relevant object."
  ].join("\n");
  const visualContext = [
    "Do not classify the story into a genre.",
    `Scene events, for visual reference only: ${anonymize(body).slice(0, 900)}`,
    `Anonymous protagonist traits: ${traits.join("、")}.`,
    `Visual inspiration: ${sceneLines.map(anonymize).join(" / ")}.`,
  ].join("\n");
  // Keep the no-lettering rules intact even when the story or encounter list is long.
  return `${artworkOnly}\n${visualContext.slice(0, 2048 - artworkOnly.length - 1)}`;
}
