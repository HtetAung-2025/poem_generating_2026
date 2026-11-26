import assert from "node:assert/strict";
import test from "node:test";
import { genreBackgroundUrl, genreBackgroundUrls } from "../lib/genre-background.mjs";

const genres = {
  mystery: "01-Everyday-Mystery",
  adventure: "02-Adventure-Fantasy",
  human: "03-Human-Drama",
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

test("each genre resolves to a stable WebP from its matching background folder", () => {
  for (const [genre, folder] of Object.entries(genres)) {
    const url = genreBackgroundUrl(genre, "AB23456789");
    assert.match(url, new RegExp(`/Novel-Genre-Backgrounds/${folder}/(?:0[1-9]|1\\d|20)\\.webp$`));
    assert.equal(genreBackgroundUrl(genre, "AB23456789"), url);
  }
});

test("legacy social genre shares human drama art and unknown genres use the fallback", () => {
  assert.match(genreBackgroundUrl("social", "AB23456789"), /03-Human-Drama/);
  assert.equal(genreBackgroundUrl("unknown", "AB23456789"), null);
});

test("each genre exposes twenty local backgrounds and prefers Supabase URLs when loaded", () => {
  const local = genreBackgroundUrls("mystery");
  assert.equal(local.length, 20);
  assert.equal(local[0], "/art/genres/Novel-Genre-Backgrounds/01-Everyday-Mystery/01.webp");
  const remote = Array.from({ length: 20 }, (_, index) => `https://project.supabase.co/${index + 1}.webp`);
  assert.match(genreBackgroundUrl("mystery", "AB23456789", remote),
    /^https:\/\/project\.supabase\.co\/\d+\.webp$/);
});
