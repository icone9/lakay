CREATE TABLE `cleanup_campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`cleanup_id` text NOT NULL,
	`team_id` text NOT NULL,
	`created_by` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`completion_criteria` text NOT NULL,
	`currency` text DEFAULT 'HTG' NOT NULL,
	`budget` text NOT NULL,
	`expense_minor` integer NOT NULL,
	`compensation_minor` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`cleanup_id`) REFERENCES `cleanups`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cleanup_campaigns_cleanup_idx` ON `cleanup_campaigns` (`cleanup_id`);--> statement-breakpoint
CREATE INDEX `cleanup_campaigns_team_status_idx` ON `cleanup_campaigns` (`team_id`,`status`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `cleanup_campaigns_status_idx` ON `cleanup_campaigns` (`status`,`updated_at`,`id`);