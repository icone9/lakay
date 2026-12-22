CREATE TABLE `auto_renewals` (
	`request_id` text PRIMARY KEY NOT NULL,
	`customer_at` integer,
	`provider_at` integer,
	`paused_reason` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `collection_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
-- Lakay's automatic actions (renewal invoices) need a creator that is neither the household nor
-- the company. This account is banned and has no phone or password: nobody can sign in as it.
INSERT INTO `users` (`id`,`name`,`email`,`email_verified`,`locale`,`role`,`banned`) VALUES ('system','Lakay','system@lakay.invalid',1,'ht','system',1) ON CONFLICT DO NOTHING;
