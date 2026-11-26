import { plots } from "./plots.mjs";

const titleVariants = [
  "の朝",
  "の夜",
  "の扉",
  "の帰り道",
  "の約束",
  "の灯り",
  "の記憶",
  "の道しるべ",
  "の出会い",
  "の物語",
  "の扉の向こう",
  "の次のひらめき"
];

export function naturalBookTitle(genreId, visitorName, selections, visitorCode, encounters = []) {
  const titles = plots[genreId]?.titles;
  if (!titles?.length) return null;

  const motifs = encounters
    .map((student) => student.source?.motif)
    .filter((motif) => typeof motif === "string")
    .sort();
  const seed = [visitorCode, visitorName, Object.values(selections).join("|"), ...motifs].join("|");
  let hash = 0;
  for (const character of seed) {
    hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  }
  return titles[hash % titles.length];
}

export function uniqueNaturalBookTitle(baseTitle, usedTitles, visitorName, selections, encounters = []) {
  const used = new Set(usedTitles);
  if (!used.has(baseTitle)) return baseTitle;

  const motifs = encounters
    .map((student) => student.source?.motif)
    .filter((motif) => typeof motif === "string");
  const stem = baseTitle.replace(/[。．、．、]$/u, "");
  const name = visitorName.trim().replace(/[。、]/gu, "");
  const traitValues = Object.values(selections).filter((value) => typeof value === "string");

  const candidates = [
    ...motifs.map((motif) => `${stem}――${motif}。`),
    ...titleVariants.map((variant) => `${stem}${variant}。`),
    name ? `${name}の${stem}。` : "",
    ...traitValues.map((value) => `${stem}――${value}。`)
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (!used.has(candidate)) return candidate;
  }
  return `${stem}――見つけた物語。`;
}
