import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const visits = sqliteTable("visits", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  creationKey: text("creation_key").notNull().unique(),
  selections: text("selections").notNull(),
  genre: text("genre").notNull(),
  original: text("original").notNull(),
  encounters: text("encounters").notNull(),
  current: text("current").notNull(),
  revision: integer("revision").notNull().default(0),
  finalStory: text("final_story"),
  secondChapter: text("second_chapter"),
  visitorName: text("visitor_name").notNull().default("来場者"),
  drafts: text("drafts").notNull().default("[]"),
  finishedAt: integer("finished_at"),
  videoStatus: text("video_status").notNull().default("idle"),
  videoJob: text("video_job"),
  videoStarted: integer("video_started"),
  videoKey: text("video_key"),
  videoType: text("video_type")
});
