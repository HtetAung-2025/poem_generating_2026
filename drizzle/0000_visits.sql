CREATE TABLE `visits` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`creation_key` text NOT NULL,
	`selections` text NOT NULL,
	`genre` text NOT NULL,
	`original` text NOT NULL,
	`encounters` text NOT NULL,
	`current` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`final_story` text,
	`video_status` text DEFAULT 'idle' NOT NULL,
	`video_job` text,
	`video_started` integer,
	`video_key` text,
	`video_type` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `visits_code_unique` ON `visits` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `visits_creation_key_unique` ON `visits` (`creation_key`);