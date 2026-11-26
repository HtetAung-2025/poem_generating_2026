import type { CSSProperties } from "react";
import { genreBackgroundUrl } from "./genre-background.mjs";

type GenreArtworkStyle = CSSProperties & { "--genre-artwork": string };

export function genreArtworkStyle(
  genreId: string | null,
  visitorCode: string,
  backgrounds?: string[]
): GenreArtworkStyle | undefined {
  const image = genreBackgroundUrl(genreId, visitorCode, backgrounds);
  return image ? { "--genre-artwork": `url("${image}")` } : undefined;
}
