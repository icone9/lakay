CREATE TABLE `fund_contributions` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text,
	`recorded_by` text NOT NULL,
	`client_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`donor_name` text DEFAULT '' NOT NULL,
	`method` text NOT NULL,
	`provider` text NOT NULL,
	`provider_key` text NOT NULL,
	`reference` text NOT NULL,
	`reference_key` text NOT NULL,
	`received_at` integer NOT NULL,
	`status` text DEFAULT 'recorded' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `cleanup_campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fund_contributions_client_idx` ON `fund_contributions` (`recorded_by`,`client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `fund_contributions_reference_idx` ON `fund_contributions` (`method`,`provider_key`,`reference_key`) WHERE "fund_contributions"."status" = 'recorded';--> statement-breakpoint
CREATE INDEX `fund_contributions_campaign_idx` ON `fund_contributions` (`campaign_id`,`status`,`id`);--> statement-breakpoint
CREATE TABLE `manual_payouts` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`claim_id` text NOT NULL,
	`recipient_id` text NOT NULL,
	`recorded_by` text NOT NULL,
	`client_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`method` text,
	`provider` text,
	`provider_key` text,
	`reference` text,
	`reference_key` text,
	`paid_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `cleanup_campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`claim_id`) REFERENCES `campaign_claims`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recipient_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `manual_payouts_client_idx` ON `manual_payouts` (`recorded_by`,`client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `manual_payouts_reference_idx` ON `manual_payouts` (`method`,`provider_key`,`reference_key`);--> statement-breakpoint
CREATE INDEX `manual_payouts_campaign_idx` ON `manual_payouts` (`campaign_id`,`status`,`id`);--> statement-breakpoint
CREATE INDEX `manual_payouts_claim_recipient_idx` ON `manual_payouts` (`claim_id`,`recipient_id`,`status`);--> statement-breakpoint
CREATE INDEX `manual_payouts_recipient_idx` ON `manual_payouts` (`recipient_id`,`id`);--> statement-breakpoint
CREATE TABLE `payment_proofs` (
	`id` text PRIMARY KEY NOT NULL,
	`payout_id` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`key` text NOT NULL,
	`sha256` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`payout_id`) REFERENCES `manual_payouts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `payment_proofs_payout_idx` ON `payment_proofs` (`payout_id`);--> statement-breakpoint
CREATE INDEX `payment_proofs_hash_idx` ON `payment_proofs` (`sha256`);