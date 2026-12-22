CREATE TABLE `gateway_payouts` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`payout_id` text NOT NULL,
	`recipient_id` text NOT NULL,
	`msisdn` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`gateway_id` integer,
	`status` text DEFAULT 'requested' NOT NULL,
	`moncash_transaction_id` text,
	`failure_reason` text DEFAULT '' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`recipient_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gateway_payouts_open_idx` ON `gateway_payouts` (`kind`,`payout_id`) WHERE "gateway_payouts"."status" != 'failed';--> statement-breakpoint
CREATE INDEX `gateway_payouts_status_idx` ON `gateway_payouts` (`status`,`id`);--> statement-breakpoint
CREATE TABLE `payout_destinations` (
	`user_id` text PRIMARY KEY NOT NULL,
	`msisdn` text NOT NULL,
	`confirmed_at` integer,
	`code_hash` text,
	`code_expires_at` integer,
	`attempts` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
-- MonCash payouts through Icone Pay. Custom guards below are not represented in the Drizzle snapshot.
-- A transfer is only created for an approved company payout / reserved fund payout, with the same
-- amount and recipient, never by the recipient; its identity never changes afterwards.
CREATE TRIGGER gateway_payouts_initial BEFORE INSERT ON gateway_payouts
WHEN NEW.status!='requested' OR NEW.recipient_id=NEW.created_by
 OR NOT ((NEW.kind='company' AND EXISTS(SELECT 1 FROM company_payouts WHERE id=NEW.payout_id AND status='approved' AND amount_minor=NEW.amount_minor AND recipient_id=NEW.recipient_id))
  OR (NEW.kind='fund' AND EXISTS(SELECT 1 FROM manual_payouts WHERE id=NEW.payout_id AND status='draft' AND amount_minor=NEW.amount_minor AND recipient_id=NEW.recipient_id)))
BEGIN SELECT RAISE(ABORT, 'payout_gateway_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER gateway_payouts_immutable BEFORE UPDATE ON gateway_payouts
WHEN NEW.id IS NOT OLD.id OR NEW.kind IS NOT OLD.kind OR NEW.payout_id IS NOT OLD.payout_id OR NEW.recipient_id IS NOT OLD.recipient_id OR NEW.msisdn IS NOT OLD.msisdn OR NEW.amount_minor IS NOT OLD.amount_minor OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at
 OR (OLD.gateway_id IS NOT NULL AND NEW.gateway_id IS NOT OLD.gateway_id) OR OLD.status IN ('paid','failed') AND NEW.status IS NOT OLD.status
BEGIN SELECT RAISE(ABORT, 'payout_gateway_immutable'); END;
--> statement-breakpoint
-- Company payouts: 'sent' still needs an uploaded proof, except an 'online' send, which needs
-- its paid MonCash transfer instead (and nothing else can claim to be 'online').
DROP TRIGGER company_payouts_transition;
--> statement-breakpoint
CREATE TRIGGER company_payouts_transition BEFORE UPDATE ON company_payouts
WHEN NEW.version!=OLD.version+1 OR json_array_length(NEW.history)!=json_array_length(OLD.history)+1
 OR NOT((OLD.status=NEW.status) OR (OLD.status='requested' AND NEW.status IN ('approved','rejected','cancelled')) OR (OLD.status='approved' AND NEW.status IN ('sent','cancelled')) OR (OLD.status='sent' AND NEW.status IN ('confirmed','disputed')) OR (OLD.status='confirmed' AND NEW.status='disputed') OR (OLD.status='disputed' AND NEW.status='confirmed'))
 OR (NEW.status='approved' AND OLD.status!='approved' AND (NEW.approved_by=OLD.created_by OR NEW.approved_by=OLD.recipient_id OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.approved_by AND role='admin' AND banned=0)))
 OR (NEW.status='sent' AND OLD.status!='sent' AND (OLD.status!='approved' OR NEW.reference_key IS NULL OR NEW.method IS NULL OR NEW.paid_at IS NULL
   OR (NEW.method!='online' AND NOT EXISTS(SELECT 1 FROM company_documents WHERE kind='payout' AND target_id=OLD.id))
   OR (NEW.method='online' AND NOT EXISTS(SELECT 1 FROM gateway_payouts g WHERE g.kind='company' AND g.payout_id=OLD.id AND g.status='paid' AND g.amount_minor=OLD.amount_minor AND g.recipient_id=OLD.recipient_id))))
 OR (OLD.status IN ('sent','confirmed','disputed') AND (NEW.method IS NOT OLD.method OR NEW.provider IS NOT OLD.provider OR NEW.provider_key IS NOT OLD.provider_key OR NEW.reference IS NOT OLD.reference OR NEW.reference_key IS NOT OLD.reference_key OR NEW.paid_at IS NOT OLD.paid_at))
 OR (NEW.status IN ('confirmed','disputed') AND NEW.status!=OLD.status AND json_extract(NEW.history,'$[#-1].actorId')!=OLD.recipient_id)
BEGIN SELECT RAISE(ABORT, 'billing_payout_state'); END;
--> statement-breakpoint
CREATE TRIGGER manual_payouts_online_sent BEFORE UPDATE ON manual_payouts
WHEN NEW.method='online' AND NEW.method IS NOT OLD.method AND (OLD.status!='draft' OR NEW.status!='sent' OR NOT EXISTS(SELECT 1 FROM gateway_payouts g WHERE g.kind='fund' AND g.payout_id=OLD.id AND g.status='paid' AND g.amount_minor=OLD.amount_minor AND g.recipient_id=OLD.recipient_id))
BEGIN SELECT RAISE(ABORT, 'fund_online_invalid'); END;
--> statement-breakpoint
-- While a MonCash transfer is in flight or done, the payout can't be cancelled or recorded as
-- sent by hand: that could pay twice.
CREATE TRIGGER company_payouts_transfer_lock BEFORE UPDATE ON company_payouts
WHEN NEW.status!=OLD.status AND (NEW.status='cancelled' OR (NEW.status='sent' AND NEW.method!='online'))
 AND EXISTS(SELECT 1 FROM gateway_payouts g WHERE g.kind='company' AND g.payout_id=OLD.id AND g.status IN ('requested','processing','paid'))
BEGIN SELECT RAISE(ABORT, 'payout_in_progress'); END;
--> statement-breakpoint
CREATE TRIGGER manual_payouts_transfer_lock BEFORE UPDATE ON manual_payouts
WHEN NEW.status!=OLD.status AND (NEW.status='cancelled' OR (NEW.status='sent' AND NEW.method!='online'))
 AND EXISTS(SELECT 1 FROM gateway_payouts g WHERE g.kind='fund' AND g.payout_id=OLD.id AND g.status IN ('requested','processing','paid'))
BEGIN SELECT RAISE(ABORT, 'payout_in_progress'); END;
