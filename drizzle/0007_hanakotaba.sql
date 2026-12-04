ALTER TABLE "ID" ADD COLUMN hanakotaba TEXT;
--> statement-breakpoint
CREATE TABLE students (
  code TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL,
  hanakotaba TEXT
);
