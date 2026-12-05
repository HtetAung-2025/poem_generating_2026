import type { createOriginal } from "./story.mjs";
import type { students } from "./story-data.mjs";

export type Selections = Record<string, string>;
export type Student = Omit<(typeof students)[number], "selections" | "source" | "project" | "presentation"> & {
  selections: Selections | null;
  selectionsTemporary?: boolean;
  source?: (typeof students)[number]["source"];
  project?: string | null;
  presentation?: string;
};
export type Story = {
  title: string;
  body: string;
  count: number;
  accent: string;
  videoLines: string[];
};
export type Original = ReturnType<typeof createOriginal>;
export type Draft = { number: number; story: Story };
export type Book = {
  id: string;
  number: number;
  title: string;
  author: string;
  genre: string;
  genreId: string | null;
  coverUrl: string | null;
  chapter?: "second";
};
export type Visit = {
  code: string;
  bookId: string | null;
  revision: number;
  selections: Selections;
  name: string;
  hanakotaba: string | null;
  flowers: string | null;
  genre: string;
  genreId: string | null;
  genreDescription: string;
  original: Story | null;
  drafts: Draft[];
  encounters: Student[];
  story: Story | null;
  final: Story | null;
  imageStatus: "idle" | "pending" | "rendering" | "ready" | "failed" | "unavailable";
  imageMessage: string | null;
  imageRetryable: boolean;
  imageUrl: string | null;
};
