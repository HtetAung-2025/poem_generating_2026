"use client";

import { useEffect, useState } from "react";

type GenreDetails = { label: string; description: string; backgrounds: string[] };
type GenreCatalog = Record<string, GenreDetails>;
type GenreResponse = { genres?: { id?: unknown; label?: unknown; description?: unknown; backgrounds?: unknown }[] };

let cached: GenreCatalog | null = null;
let pending: Promise<GenreCatalog> | null = null;

function fetchGenreBackgrounds() {
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    pending = fetch("/api/genres", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Genre API returned HTTP ${response.status}.`);
        return response.json() as Promise<GenreResponse>;
      })
      .then((data) => {
        if (!Array.isArray(data.genres)) throw new Error("Genre API returned an invalid response.");
        const catalog: GenreCatalog = {};
        for (const genre of data.genres) {
          if (typeof genre.id !== "string" || typeof genre.label !== "string" ||
              typeof genre.description !== "string" || !Array.isArray(genre.backgrounds) ||
              !genre.backgrounds.every((url) => typeof url === "string")) {
            throw new Error("Genre API returned invalid genre records.");
          }
          catalog[genre.id] = {
            label: genre.label, description: genre.description, backgrounds: genre.backgrounds
          };
        }
        cached = catalog;
        return catalog;
      })
      .catch((error: unknown) => {
        pending = null;
        throw error;
      });
  }
  return pending;
}

export function useGenres() {
  const [catalog, setCatalog] = useState(cached);
  useEffect(() => {
    let active = true;
    void fetchGenreBackgrounds()
      .then((value) => { if (active) setCatalog(value); })
      .catch((error: unknown) => {
        console.error("genre_background_load_failed", {
          error: error instanceof Error ? error.message : "UnknownError"
        });
      });
    return () => { active = false; };
  }, []);
  return catalog;
}
