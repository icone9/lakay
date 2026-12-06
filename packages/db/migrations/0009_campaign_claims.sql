CREATE TABLE `campaign_claims` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`budget_index` integer NOT NULL,
	`created_by` text NOT NULL,
	`description` text NOT NULL,
	`allocations` text NOT NULL,
	`requested_minor` integer NOT NULL,
	`approved_allocations` text DEFAULT '[]' NOT NULL,
	`approved_minor` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `cleanup_campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `campaign_claims_budget_idx` ON `campaign_claims` (`campaign_id`,`budget_index`);--> statement-breakpoint
CREATE INDEX `campaign_claims_status_id_idx` ON `campaign_claims` (`status`,`id`);--> statement-breakpoint
CREATE TABLE `claim_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`claim_id` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`key` text NOT NULL,
	`sha256` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`claim_id`) REFERENCES `campaign_claims`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `claim_receipts_hash_idx` ON `claim_receipts` (`sha256`);--> statement-breakpoint
CREATE INDEX `claim_receipts_claim_idx` ON `claim_receipts` (`claim_id`);