ALTER TABLE `cleanups` ADD `reviewed_by` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `cleanups` ADD `reviewed_at` integer;--> statement-breakpoint
ALTER TABLE `cleanups` ADD `review_reason` text;