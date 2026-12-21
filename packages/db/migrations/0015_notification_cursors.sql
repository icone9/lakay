CREATE TABLE `notification_cursors` (
	`name` text PRIMARY KEY NOT NULL,
	`seq` integer NOT NULL
);
--> statement-breakpoint
-- Start after existing history: followers are only told about what happens from now on.
INSERT INTO `notification_cursors` (`name`, `seq`) SELECT 'place_updates', COALESCE(MAX(`seq`), 0) FROM `place_updates`;
