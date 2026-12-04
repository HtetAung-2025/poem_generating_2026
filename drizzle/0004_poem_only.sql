ALTER TABLE visits ADD COLUMN legacy_poem TEXT;
--> statement-breakpoint
UPDATE visits
SET legacy_poem = json_object(
  'studentName', json_extract(second_chapter, '$.studentName'),
  'poem', json_extract(second_chapter, '$.poem')
)
WHERE second_chapter IS NOT NULL AND json_type(second_chapter, '$.poem') IS NOT NULL
  AND json_type(second_chapter, '$.poem') <> 'null';
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN genre;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN original;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN encounters;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN current;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN drafts;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN final_story;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN second_chapter;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN finished_at;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN video_status;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN video_job;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN video_started;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN video_key;
--> statement-breakpoint
ALTER TABLE visits DROP COLUMN video_type;
