CREATE TABLE `site_caretakers` (
	`site_id` text NOT NULL,
	`user_id` text NOT NULL,
	`joined_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`site_id`, `user_id`),
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `site_caretakers_user_idx` ON `site_caretakers` (`user_id`);--> statement-breakpoint
CREATE TABLE `site_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`user_id` text NOT NULL,
	`result` text NOT NULL,
	`photo_id` text,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`photo_id`) REFERENCES `photos`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `site_checks_site_created_idx` ON `site_checks` (`site_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `site_checks_user_created_idx` ON `site_checks` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `sites` (
	`id` text PRIMARY KEY NOT NULL,
	`created_by` text NOT NULL,
	`community_id` text,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`schedule` text,
	`note` text,
	`photo_id` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`stage` text DEFAULT 'proposed' NOT NULL,
	`condition` text DEFAULT 'ok' NOT NULL,
	`activated_by` text,
	`activated_at` integer,
	`verified_at` integer,
	`last_checked_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`community_id`) REFERENCES `communities`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`photo_id`) REFERENCES `photos`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`activated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sites_lat_lng_idx` ON `sites` (`lat`,`lng`);--> statement-breakpoint
CREATE INDEX `sites_community_idx` ON `sites` (`community_id`);--> statement-breakpoint
ALTER TABLE `cleanups` ADD `disposal` text;--> statement-breakpoint
ALTER TABLE `cleanups` ADD `disposal_site_id` text REFERENCES sites(id);