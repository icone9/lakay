CREATE TABLE `place_follows` (
	`place_id` text NOT NULL,
	`user_id` text NOT NULL,
	`last_seen_seq` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`place_id`, `user_id`),
	FOREIGN KEY (`place_id`) REFERENCES `reports`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `place_follows_user_idx` ON `place_follows` (`user_id`);--> statement-breakpoint
CREATE TABLE `place_updates` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`event_key` text NOT NULL,
	`place_id` text NOT NULL,
	`report_id` text NOT NULL,
	`cleanup_id` text,
	`kind` text NOT NULL,
	`cleanup_title` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`place_id`) REFERENCES `reports`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`report_id`) REFERENCES `reports`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cleanup_id`) REFERENCES `cleanups`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `place_updates_event_key_unique` ON `place_updates` (`event_key`);--> statement-breakpoint
CREATE INDEX `place_updates_place_seq_idx` ON `place_updates` (`place_id`,`seq`);--> statement-breakpoint
ALTER TABLE `reports` ADD `place_id` text REFERENCES reports(id);--> statement-breakpoint
ALTER TABLE `reports` ADD `previous_report_id` text REFERENCES reports(id);--> statement-breakpoint
CREATE INDEX `reports_place_idx` ON `reports` (`place_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `reports_previous_idx` ON `reports` (`previous_report_id`);
--> statement-breakpoint
-- Public timeline milestones are written atomically with their source change.
CREATE TABLE __place_update_backfill (
  event_key TEXT, place_id TEXT, report_id TEXT, cleanup_id TEXT,
  kind TEXT, cleanup_title TEXT, created_at INTEGER
);

--> statement-breakpoint
INSERT INTO __place_update_backfill (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
SELECT 'report:' || r.id AS event_key, COALESCE(r.place_id, r.id) AS place_id, r.id AS report_id, NULL AS cleanup_id, CASE WHEN r.previous_report_id IS NULL THEN 'reported' ELSE 'dumping_returned' END AS kind, NULL AS cleanup_title, r.created_at AS created_at FROM reports r;

--> statement-breakpoint
INSERT INTO __place_update_backfill (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
SELECT 'cleanup:' || c.id || ':planned', COALESCE(r.place_id, r.id), r.id, c.id, 'cleanup_planned', c.title, c.created_at FROM cleanups c JOIN reports r ON r.id = c.report_id WHERE 1;

--> statement-breakpoint
INSERT INTO __place_update_backfill (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
SELECT 'cleanup:' || c.id || ':started', COALESCE(r.place_id, r.id), r.id, c.id, 'cleanup_started', c.title, COALESCE(c.started_at, c.created_at) FROM cleanups c JOIN reports r ON r.id = c.report_id WHERE c.started_at IS NOT NULL OR c.status IN ('active','submitted','verified');

--> statement-breakpoint
INSERT INTO __place_update_backfill (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
SELECT 'cleanup:' || c.id || ':verified', COALESCE(r.place_id, r.id), r.id, c.id, 'cleanup_verified', c.title, COALESCE(c.verified_at, c.created_at) FROM cleanups c JOIN reports r ON r.id = c.report_id WHERE c.status = 'verified';

--> statement-breakpoint
INSERT INTO __place_update_backfill (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
SELECT 'cleanup:' || c.id || ':cancelled', COALESCE(r.place_id, r.id), r.id, c.id, 'cleanup_cancelled', c.title, c.created_at FROM cleanups c JOIN reports r ON r.id = c.report_id WHERE c.status = 'cancelled';

--> statement-breakpoint
INSERT INTO __place_update_backfill (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
SELECT 'cleanup:' || c.id || ':rejected', COALESCE(r.place_id, r.id), r.id, c.id, 'cleanup_rejected', c.title, COALESCE(c.reviewed_at, c.created_at) FROM cleanups c JOIN reports r ON r.id = c.report_id WHERE c.status = 'rejected';

--> statement-breakpoint
INSERT INTO __place_update_backfill (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
SELECT 'pickup:' || p.cleanup_id || ':' || p.version || ':' || p.status, COALESCE(r.place_id, r.id), r.id, c.id, 'pickup_' || p.status, c.title, COALESCE(p.collected_at, p.updated_at) FROM cleanup_pickups p JOIN cleanups c ON c.id = p.cleanup_id JOIN reports r ON r.id = c.report_id;

--> statement-breakpoint
INSERT INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at) SELECT * FROM __place_update_backfill ORDER BY created_at, event_key;
--> statement-breakpoint
DROP TABLE __place_update_backfill;

--> statement-breakpoint
CREATE TRIGGER place_report_insert AFTER INSERT ON reports BEGIN
  INSERT OR IGNORE INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at) VALUES (
    'report:' || NEW.id, COALESCE(NEW.place_id, NEW.id), NEW.id, NULL,
    CASE WHEN NEW.previous_report_id IS NULL THEN 'reported' ELSE 'dumping_returned' END,
    NULL, NEW.created_at
  );
END;
--> statement-breakpoint

CREATE TRIGGER place_cleanup_insert AFTER INSERT ON cleanups WHEN NEW.report_id IS NOT NULL BEGIN
  INSERT OR IGNORE INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at) SELECT 'cleanup:' || NEW.id || ':planned', COALESCE(r.place_id, r.id), r.id, NEW.id, 'cleanup_planned', NEW.title, NEW.created_at FROM reports r WHERE r.id = NEW.report_id AND (1);
  INSERT OR IGNORE INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at) SELECT 'cleanup:' || NEW.id || ':started', COALESCE(r.place_id, r.id), r.id, NEW.id, 'cleanup_started', NEW.title, COALESCE(NEW.started_at, NEW.created_at) FROM reports r WHERE r.id = NEW.report_id AND (NEW.started_at IS NOT NULL OR NEW.status IN ('active','submitted','verified'));
  INSERT OR IGNORE INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at) SELECT 'cleanup:' || NEW.id || ':verified', COALESCE(r.place_id, r.id), r.id, NEW.id, 'cleanup_verified', NEW.title, COALESCE(NEW.verified_at, NEW.created_at) FROM reports r WHERE r.id = NEW.report_id AND (NEW.status = 'verified');
  INSERT OR IGNORE INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at) SELECT 'cleanup:' || NEW.id || ':cancelled', COALESCE(r.place_id, r.id), r.id, NEW.id, 'cleanup_cancelled', NEW.title, NEW.created_at FROM reports r WHERE r.id = NEW.report_id AND (NEW.status = 'cancelled');
  INSERT OR IGNORE INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at) SELECT 'cleanup:' || NEW.id || ':rejected', COALESCE(r.place_id, r.id), r.id, NEW.id, 'cleanup_rejected', NEW.title, COALESCE(NEW.reviewed_at, NEW.created_at) FROM reports r WHERE r.id = NEW.report_id AND (NEW.status = 'rejected');
END;
--> statement-breakpoint

CREATE TRIGGER place_cleanup_status AFTER UPDATE OF status ON cleanups
WHEN NEW.report_id IS NOT NULL AND OLD.status != NEW.status AND NEW.status IN ('active','verified','cancelled','rejected') BEGIN
  INSERT OR IGNORE INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
  SELECT 'cleanup:' || NEW.id || ':' || CASE NEW.status WHEN 'active' THEN 'started' ELSE NEW.status END,
    COALESCE(r.place_id, r.id), r.id, NEW.id,
    CASE NEW.status WHEN 'active' THEN 'cleanup_started' ELSE 'cleanup_' || NEW.status END, NEW.title,
    CASE NEW.status WHEN 'verified' THEN COALESCE(NEW.verified_at, unixepoch() * 1000)
      WHEN 'active' THEN COALESCE(NEW.started_at, unixepoch() * 1000)
      WHEN 'rejected' THEN COALESCE(NEW.reviewed_at, unixepoch() * 1000) ELSE unixepoch() * 1000 END
  FROM reports r WHERE r.id = NEW.report_id;
END;
--> statement-breakpoint

CREATE TRIGGER place_pickup_insert AFTER INSERT ON cleanup_pickups  BEGIN
  INSERT OR IGNORE INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
  SELECT 'pickup:' || NEW.cleanup_id || ':' || NEW.version || ':' || NEW.status,
    COALESCE(r.place_id, r.id), r.id, c.id, 'pickup_' || NEW.status, c.title,
    COALESCE(NEW.collected_at, NEW.updated_at)
  FROM cleanups c JOIN reports r ON r.id = c.report_id WHERE c.id = NEW.cleanup_id;
END;
--> statement-breakpoint

CREATE TRIGGER place_pickup_update AFTER UPDATE ON cleanup_pickups WHEN OLD.status IS NOT NEW.status OR OLD.pickup_at IS NOT NEW.pickup_at OR OLD.collector_name IS NOT NEW.collector_name OR OLD.meeting_point IS NOT NEW.meeting_point OR OLD.destination IS NOT NEW.destination OR OLD.note IS NOT NEW.note BEGIN
  INSERT OR IGNORE INTO place_updates (event_key, place_id, report_id, cleanup_id, kind, cleanup_title, created_at)
  SELECT 'pickup:' || NEW.cleanup_id || ':' || NEW.version || ':' || NEW.status,
    COALESCE(r.place_id, r.id), r.id, c.id, CASE WHEN OLD.status = 'scheduled' AND NEW.status = 'scheduled' THEN 'pickup_updated' ELSE 'pickup_' || NEW.status END, c.title,
    COALESCE(NEW.collected_at, NEW.updated_at)
  FROM cleanups c JOIN reports r ON r.id = c.report_id WHERE c.id = NEW.cleanup_id;
END;
