import type { createOriginal } from "./story.mjs";
import type { students } from "./story-data.mjs";

export type Selections = Record<string, string>;
export type Student = (typeof students)[number] & { selectionsTemporary?: boolean };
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
};
export type VisitorVideoInteraction = {
  studentId: string;
  studentName: string;
  project: string | null;
  presentation: string | null;
  motif: string | null;
  storyContribution: string;
};
export type VisitorVideoPerspective = {
  studentId: string;
  studentName: string;
  text: string;
  source: "presentation" | "profile selections";
};
export type VisitorVideoData = {
  visitorId: string;
  originalThought: string;
  studentInteractions: VisitorVideoInteraction[];
  encounteredPerspectives: VisitorVideoPerspective[];
  emotionalChange: string;
  novelTitle: string;
  novelText: string;
  finalMessage: string;
  coverImage: string | null;
};
export type RemotionRenderStatus = "idle" | "pending" | "rendering" | "completed" | "failed" | "unavailable";
export type Visit = {
  code: string;
  bookId: string | null;
  revision: number;
  selections: Selections;
  name: string;
  genre: string;
  genreId: string | null;
  genreDescription: string;
  original: Story | null;
  drafts: Draft[];
  encounters: Student[];
  story: Story | null;
  final: Story | null;
  videoStatus: "idle" | "pending" | "rendering" | "ready" | "failed" | "unavailable";
  videoMessage: string | null;
  videoRetryAt: number | null;
  videoUrl: string | null;
  remotionVideoStatus: RemotionRenderStatus;
  remotionVideoMessage: string | null;
  remotionVideoAttempt: number;
  remotionVideoUrl: string | null;
  imageStatus: "idle" | "pending" | "rendering" | "ready" | "failed" | "unavailable";
  imageMessage: string | null;
  imageRetryable: boolean;
  imageUrl: string | null;
};
