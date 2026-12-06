CREATE TABLE `team_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`created_by` text NOT NULL,
	`client_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`meeting_point` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`frequency` text NOT NULL,
	`weekday` integer NOT NULL,
	`week_of_month` integer DEFAULT 1 NOT NULL,
	`time` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`status` text DEFAULT 'active' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_schedules_creator_client_idx` ON `team_schedules` (`created_by`,`client_id`);--> statement-breakpoint
CREATE INDEX `team_schedules_team_status_idx` ON `team_schedules` (`team_id`,`status`,`created_at`,`id`);--> statement-breakpoint
ALTER TABLE `cleanups` ADD `schedule_id` text REFERENCES team_schedules(id);--> statement-breakpoint
ALTER TABLE `cleanups` ADD `occurrence_date` text;--> statement-breakpoint
CREATE UNIQUE INDEX `cleanups_schedule_date_idx` ON `cleanups` (`schedule_id`,`occurrence_date`);