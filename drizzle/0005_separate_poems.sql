CREATE TABLE poems (
  visit_id TEXT PRIMARY KEY NOT NULL REFERENCES visits(id),
  revision INTEGER NOT NULL DEFAULT 0,
  poem_work TEXT,
  legacy_poem TEXT
);
--> statement-breakpoint
INSERT INTO poems (visit_id, revision, poem_work, legacy_poem)
SELECT id, revision, poem_work, legacy_poem FROM visits;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN poem_work;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN legacy_poem;
