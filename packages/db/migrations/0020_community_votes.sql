CREATE TABLE `community_votes` (
	`user_id` text NOT NULL,
	`week` text NOT NULL,
	`community_id` text NOT NULL,
	`score` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`user_id`, `week`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`community_id`) REFERENCES `communities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `community_votes_community_week_idx` ON `community_votes` (`community_id`,`week`);--> statement-breakpoint
CREATE TRIGGER `community_votes_score_insert` BEFORE INSERT ON `community_votes`
WHEN NEW.`score` NOT BETWEEN 1 AND 5 BEGIN SELECT RAISE(ABORT, 'vote_score'); END;
--> statement-breakpoint
CREATE TRIGGER `community_votes_score_update` BEFORE UPDATE OF `score` ON `community_votes`
WHEN NEW.`score` NOT BETWEEN 1 AND 5 BEGIN SELECT RAISE(ABORT, 'vote_score'); END;
