import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const visits = sqliteTable("visitor_ID", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  creationKey: text("creation_key").notNull().unique(),
  selections: text("selections").notNull(),
  revision: integer("revision").notNull().default(0),
  visitorName: text("visitor_name").notNull().default("来場者"),
  hanakotaba: text("hanakotaba"),
  flowers: text("flowers"),
});

export const students = sqliteTable("students", {
  code: text("code").primaryKey(),
  data: text("data").notNull(),
  hanakotaba: text("hanakotaba"),
  flowers: text("flowers"),
});

export const poems = sqliteTable("generated-poems", {
  visitId: text("visit_id").primaryKey().references(() => visits.id),
  revision: integer("revision").notNull().default(0),
  poemWork: text("poem_work"),
  legacyPoem: text("legacy_poem"),
});
