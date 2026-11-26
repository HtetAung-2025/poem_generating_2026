ALTER TABLE `visits` ADD `visitor_name` text DEFAULT '来場者' NOT NULL;--> statement-breakpoint
ALTER TABLE `visits` ADD `drafts` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `visits` ADD `finished_at` integer;