export const GENRE_FOLDERS = {
  mystery: "01-Everyday-Mystery",
  adventure: "02-Adventure-Fantasy",
  human: "03-Human-Drama",
  social: "03-Human-Drama",
  youth: "04-Youth-and-Romance",
  science: "05-Science-Fiction",
  suspense: "06-Psychological-Suspense",
  historical: "07-Historical-Fiction",
  magical: "08-Magical-Realism",
  horror: "09-Horror",
  philosophy: "10-Philosophical-Fiction",
  slice: "11-Slice-of-Life",
  surreal: "12-Surreal-Fiction"
};

export function genreBackgroundUrls(genreId) {
  const folder = GENRE_FOLDERS[genreId];
  if (!folder) return null;

  return Array.from({ length: 20 }, (_, index) =>
    `/art/genres/Novel-Genre-Backgrounds/${folder}/${String(index + 1).padStart(2, "0")}.webp`);
}

export function genreBackgroundUrl(genreId, visitorCode, backgrounds) {
  const localBackgrounds = genreBackgroundUrls(genreId);
  if (!localBackgrounds) return null;

  let hash = 0;
  for (const character of visitorCode) {
    hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  }
  const sources = backgrounds?.length ? backgrounds : localBackgrounds;
  return sources[hash % sources.length];
}
