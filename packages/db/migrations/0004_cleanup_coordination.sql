CREATE TABLE `cleanup_help_offers` (
	`id` text PRIMARY KEY NOT NULL,
	`cleanup_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`note` text NOT NULL,
	`status` text DEFAULT 'offered' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`cleanup_id`) REFERENCES `cleanups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cleanup_help_user_kind_idx` ON `cleanup_help_offers` (`cleanup_id`,`user_id`,`kind`);--> statement-breakpoint
CREATE INDEX `cleanup_help_cleanup_status_idx` ON `cleanup_help_offers` (`cleanup_id`,`status`);--> statement-breakpoint
CREATE TABLE `cleanup_pickups` (
	`cleanup_id` text PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'needed' NOT NULL,
	`collector_name` text,
	`pickup_at` integer,
	`meeting_point` text,
	`destination` text,
	`note` text,
	`collected_at` integer,
	`updated_by` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`cleanup_id`) REFERENCES `cleanups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
