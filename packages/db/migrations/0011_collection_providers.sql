CREATE TABLE `collection_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`provider_id` text NOT NULL,
	`client_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`price_minor` integer NOT NULL,
	`currency` text DEFAULT 'HTG' NOT NULL,
	`billing_period` text DEFAULT 'monthly' NOT NULL,
	`weekdays` text NOT NULL,
	`window_start` text NOT NULL,
	`window_end` text NOT NULL,
	`bags_per_pickup` integer NOT NULL,
	`accepted_waste` text NOT NULL,
	`excluded_waste` text NOT NULL,
	`terms` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`provider_id`) REFERENCES `collection_providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `collection_plans_retry_idx` ON `collection_plans` (`provider_id`,`client_id`);--> statement-breakpoint
CREATE INDEX `collection_plans_provider_idx` ON `collection_plans` (`provider_id`,`status`,`id`);--> statement-breakpoint
CREATE TABLE `collection_providers` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`client_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`contact_phone` text NOT NULL,
	`disposal_policy` text NOT NULL,
	`service_areas` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `collection_providers_retry_idx` ON `collection_providers` (`owner_id`,`client_id`);--> statement-breakpoint
CREATE INDEX `collection_providers_status_idx` ON `collection_providers` (`status`,`id`);