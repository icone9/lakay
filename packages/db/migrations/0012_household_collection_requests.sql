CREATE TABLE `collection_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`address_id` text NOT NULL,
	`client_id` text NOT NULL,
	`start_date` text NOT NULL,
	`address_snapshot` text NOT NULL,
	`plan_snapshot` text NOT NULL,
	`provider_snapshot` text NOT NULL,
	`status` text DEFAULT 'requested' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`provider_id`) REFERENCES `collection_providers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`plan_id`) REFERENCES `collection_plans`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`address_id`) REFERENCES `household_addresses`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `collection_requests_retry_idx` ON `collection_requests` (`customer_id`,`client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `collection_requests_open_idx` ON `collection_requests` (`address_id`,`provider_id`) WHERE "collection_requests"."status" IN ('requested','awaiting_payment');--> statement-breakpoint
CREATE INDEX `collection_requests_customer_idx` ON `collection_requests` (`customer_id`,`id`);--> statement-breakpoint
CREATE INDEX `collection_requests_provider_idx` ON `collection_requests` (`provider_id`,`status`,`id`);--> statement-breakpoint
CREATE TABLE `household_addresses` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`client_id` text NOT NULL,
	`label` text NOT NULL,
	`contact_name` text NOT NULL,
	`contact_phone` text NOT NULL,
	`community_id` text NOT NULL,
	`street` text NOT NULL,
	`landmark` text NOT NULL,
	`instructions` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`community_id`) REFERENCES `communities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `household_addresses_retry_idx` ON `household_addresses` (`user_id`,`client_id`);--> statement-breakpoint
CREATE INDEX `household_addresses_user_idx` ON `household_addresses` (`user_id`,`status`);--> statement-breakpoint
-- Preserve request consent and historical locations/terms across later profile edits.
CREATE TRIGGER collection_requests_snapshot_immutable BEFORE UPDATE ON collection_requests
WHEN NEW.customer_id != OLD.customer_id OR NEW.provider_id != OLD.provider_id
 OR NEW.plan_id != OLD.plan_id OR NEW.address_id != OLD.address_id OR NEW.client_id != OLD.client_id
 OR NEW.start_date != OLD.start_date OR NEW.address_snapshot != OLD.address_snapshot
 OR NEW.plan_snapshot != OLD.plan_snapshot OR NEW.provider_snapshot != OLD.provider_snapshot
 OR NEW.created_at != OLD.created_at
BEGIN SELECT RAISE(ABORT, 'collection_request_snapshot_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER collection_requests_initial_state BEFORE INSERT ON collection_requests
WHEN NEW.status != 'requested' OR NEW.version != 1
BEGIN SELECT RAISE(ABORT, 'collection_request_state_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER collection_requests_transition BEFORE UPDATE ON collection_requests
WHEN NEW.version != OLD.version + 1
 OR json_array_length(NEW.history) != json_array_length(OLD.history) + 1
 OR NOT ((OLD.status = 'requested' AND NEW.status IN ('awaiting_payment','declined','cancelled'))
     OR (OLD.status = 'awaiting_payment' AND NEW.status = 'cancelled'))
BEGIN SELECT RAISE(ABORT, 'collection_request_state_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER household_addresses_open_request BEFORE UPDATE ON household_addresses
WHEN EXISTS (SELECT 1 FROM collection_requests WHERE address_id = OLD.id AND status IN ('requested','awaiting_payment'))
BEGIN SELECT RAISE(ABORT, 'household_address_in_use'); END;
