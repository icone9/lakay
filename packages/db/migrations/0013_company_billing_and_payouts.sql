CREATE TABLE `company_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`target_id` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`key` text NOT NULL,
	`sha256` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `company_documents_target_idx` ON `company_documents` (`kind`,`target_id`);--> statement-breakpoint
CREATE INDEX `company_documents_hash_idx` ON `company_documents` (`sha256`);--> statement-breakpoint
CREATE TABLE `company_invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`created_by` text NOT NULL,
	`client_id` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`gross_minor` integer NOT NULL,
	`fee_bps` integer NOT NULL,
	`fee_minor` integer NOT NULL,
	`company_minor` integer NOT NULL,
	`windows` text NOT NULL,
	`payment_instructions` text NOT NULL,
	`status` text DEFAULT 'issued' NOT NULL,
	`verified_payment_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `collection_requests`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`provider_id`) REFERENCES `collection_providers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `company_invoices_retry_idx` ON `company_invoices` (`created_by`,`client_id`);--> statement-breakpoint
CREATE INDEX `company_invoices_request_idx` ON `company_invoices` (`request_id`,`period_start`);--> statement-breakpoint
CREATE INDEX `company_invoices_status_idx` ON `company_invoices` (`status`,`id`);--> statement-breakpoint
CREATE TABLE `company_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`invoice_id` text NOT NULL,
	`recorded_by` text NOT NULL,
	`client_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`method` text NOT NULL,
	`provider` text NOT NULL,
	`provider_key` text NOT NULL,
	`reference` text NOT NULL,
	`reference_key` text NOT NULL,
	`received_at` integer NOT NULL,
	`verified_by` text,
	`status` text DEFAULT 'reported' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`invoice_id`) REFERENCES `company_invoices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`verified_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `company_payments_retry_idx` ON `company_payments` (`recorded_by`,`client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `company_payments_reference_idx` ON `company_payments` (`method`,`provider_key`,`reference_key`) WHERE "company_payments"."status" IN ('reported','verified');--> statement-breakpoint
CREATE UNIQUE INDEX `company_payments_verified_idx` ON `company_payments` (`invoice_id`) WHERE "company_payments"."status" = 'verified';--> statement-breakpoint
CREATE INDEX `company_payments_invoice_idx` ON `company_payments` (`invoice_id`,`id`);--> statement-breakpoint
CREATE TABLE `company_payouts` (
	`id` text PRIMARY KEY NOT NULL,
	`provider_id` text NOT NULL,
	`recipient_id` text NOT NULL,
	`created_by` text NOT NULL,
	`approved_by` text,
	`client_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`method` text,
	`provider` text,
	`provider_key` text,
	`reference` text,
	`reference_key` text,
	`paid_at` integer,
	`status` text DEFAULT 'requested' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`provider_id`) REFERENCES `collection_providers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recipient_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `company_payouts_retry_idx` ON `company_payouts` (`created_by`,`client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `company_payouts_reference_idx` ON `company_payouts` (`method`,`provider_key`,`reference_key`);--> statement-breakpoint
CREATE INDEX `company_payouts_provider_idx` ON `company_payouts` (`provider_id`,`status`,`id`);--> statement-breakpoint
CREATE TABLE `company_pickups` (
	`id` text PRIMARY KEY NOT NULL,
	`invoice_id` text NOT NULL,
	`local_date` text NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`gross_minor` integer NOT NULL,
	`company_minor` integer NOT NULL,
	`bags` integer,
	`lat` real,
	`lng` real,
	`completed_by` text,
	`confirmed_by` text,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`history` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`invoice_id`) REFERENCES `company_invoices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`completed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`confirmed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `company_pickups_window_idx` ON `company_pickups` (`invoice_id`,`local_date`);--> statement-breakpoint
CREATE INDEX `company_pickups_invoice_idx` ON `company_pickups` (`invoice_id`,`status`);
--> statement-breakpoint
-- Custom guards below are not represented in the Drizzle snapshot.
CREATE TRIGGER company_invoices_immutable BEFORE UPDATE ON company_invoices
WHEN NEW.id IS NOT OLD.id OR NEW.request_id IS NOT OLD.request_id OR NEW.provider_id IS NOT OLD.provider_id OR NEW.customer_id IS NOT OLD.customer_id OR NEW.created_by IS NOT OLD.created_by OR NEW.client_id IS NOT OLD.client_id OR NEW.period_start IS NOT OLD.period_start OR NEW.period_end IS NOT OLD.period_end OR NEW.gross_minor IS NOT OLD.gross_minor OR NEW.fee_bps IS NOT OLD.fee_bps OR NEW.fee_minor IS NOT OLD.fee_minor OR NEW.company_minor IS NOT OLD.company_minor OR NEW.windows IS NOT OLD.windows OR NEW.payment_instructions IS NOT OLD.payment_instructions OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'billing_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_payments_immutable BEFORE UPDATE ON company_payments
WHEN NEW.id IS NOT OLD.id OR NEW.invoice_id IS NOT OLD.invoice_id OR NEW.recorded_by IS NOT OLD.recorded_by OR NEW.client_id IS NOT OLD.client_id OR NEW.amount_minor IS NOT OLD.amount_minor OR NEW.method IS NOT OLD.method OR NEW.provider IS NOT OLD.provider OR NEW.provider_key IS NOT OLD.provider_key OR NEW.reference IS NOT OLD.reference OR NEW.reference_key IS NOT OLD.reference_key OR NEW.received_at IS NOT OLD.received_at OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'billing_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_pickups_immutable BEFORE UPDATE ON company_pickups
WHEN NEW.id IS NOT OLD.id OR NEW.invoice_id IS NOT OLD.invoice_id OR NEW.local_date IS NOT OLD.local_date OR NEW.starts_at IS NOT OLD.starts_at OR NEW.ends_at IS NOT OLD.ends_at OR NEW.gross_minor IS NOT OLD.gross_minor OR NEW.company_minor IS NOT OLD.company_minor OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'billing_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_payouts_immutable BEFORE UPDATE ON company_payouts
WHEN NEW.id IS NOT OLD.id OR NEW.provider_id IS NOT OLD.provider_id OR NEW.recipient_id IS NOT OLD.recipient_id OR NEW.created_by IS NOT OLD.created_by OR NEW.client_id IS NOT OLD.client_id OR NEW.amount_minor IS NOT OLD.amount_minor OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'billing_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER company_invoices_initial BEFORE INSERT ON company_invoices
WHEN NEW.status!='issued' OR NEW.version!=1 OR NEW.fee_bps!=1000 OR typeof(NEW.gross_minor)!='integer' OR NEW.gross_minor<1 OR NEW.gross_minor>100000000
 OR NEW.fee_minor!=CAST(NEW.gross_minor/10 AS INTEGER) OR NEW.company_minor+NEW.fee_minor!=NEW.gross_minor
 OR json_array_length(NEW.windows)<1 OR json_array_length(NEW.windows)>31
 OR (SELECT SUM(json_extract(value,'$.grossMinor')) FROM json_each(NEW.windows))!=NEW.gross_minor
 OR (SELECT SUM(json_extract(value,'$.companyMinor')) FROM json_each(NEW.windows))!=NEW.company_minor
 OR NOT EXISTS(SELECT 1 FROM collection_requests r JOIN collection_providers p ON p.id=r.provider_id WHERE r.id=NEW.request_id AND r.status='awaiting_payment' AND r.customer_id=NEW.customer_id AND r.provider_id=NEW.provider_id AND NEW.created_by!=r.customer_id AND NEW.created_by!=p.owner_id)
 OR EXISTS(SELECT 1 FROM company_invoices WHERE request_id=NEW.request_id AND status!='void' AND period_start<NEW.period_end AND period_end>NEW.period_start)
BEGIN SELECT RAISE(ABORT, 'billing_invoice_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER company_invoices_transition BEFORE UPDATE ON company_invoices
WHEN NEW.version!=OLD.version+1 OR json_array_length(NEW.history)!=json_array_length(OLD.history)+1
 OR NOT ((OLD.status='issued' AND NEW.status IN ('company_accepted','void')) OR (OLD.status='company_accepted' AND NEW.status IN ('accepted','void')) OR (OLD.status='accepted' AND NEW.status IN ('paid','void')) OR (OLD.status='paid' AND NEW.status='void' AND NOT EXISTS(SELECT 1 FROM company_pickups WHERE invoice_id=OLD.id AND status='confirmed')))
 OR (NEW.status='paid' AND NOT EXISTS(SELECT 1 FROM company_payments WHERE id=NEW.verified_payment_id AND invoice_id=OLD.id AND status='verified' AND amount_minor=OLD.gross_minor))
 OR (OLD.verified_payment_id IS NOT NEW.verified_payment_id AND NOT(OLD.verified_payment_id IS NULL AND NEW.status='paid'))
 OR (NEW.status='void' AND OLD.status!='paid' AND EXISTS(SELECT 1 FROM company_payments WHERE invoice_id=OLD.id AND status IN ('reported','verified')))
BEGIN SELECT RAISE(ABORT, 'billing_invoice_state'); END;
--> statement-breakpoint
CREATE TRIGGER company_payments_initial BEFORE INSERT ON company_payments
WHEN NEW.status!='reported' OR NEW.version!=1 OR NEW.verified_by IS NOT NULL OR NOT EXISTS(SELECT 1 FROM company_invoices WHERE id=NEW.invoice_id AND status='accepted' AND gross_minor=NEW.amount_minor)
 OR (SELECT COUNT(*) FROM company_payments WHERE invoice_id=NEW.invoice_id)>=10
BEGIN SELECT RAISE(ABORT, 'billing_payment_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER company_payments_transition BEFORE UPDATE ON company_payments
WHEN NEW.version!=OLD.version+1 OR json_array_length(NEW.history)!=json_array_length(OLD.history)+1
 OR NOT((OLD.status='reported' AND NEW.status IN ('verified','rejected')) OR (OLD.status='verified' AND NEW.status='reversed' AND EXISTS(SELECT 1 FROM company_invoices WHERE id=OLD.invoice_id AND status='void')) OR (OLD.status='reported' AND NEW.status='reported'))
 OR (NEW.status IN ('verified','rejected') AND (NEW.verified_by=OLD.recorded_by OR NOT EXISTS(SELECT 1 FROM users u JOIN company_invoices i ON i.id=OLD.invoice_id JOIN collection_providers p ON p.id=i.provider_id WHERE u.id=NEW.verified_by AND u.role='admin' AND u.banned=0 AND u.id!=i.customer_id AND u.id!=p.owner_id)))
 OR (NEW.status='verified' AND (NOT EXISTS(SELECT 1 FROM company_documents WHERE kind='payment' AND target_id=OLD.id) OR EXISTS(SELECT 1 FROM company_documents WHERE kind='payment' AND target_id=OLD.id AND uploaded_by=NEW.verified_by)))
BEGIN SELECT RAISE(ABORT, 'billing_payment_state'); END;
--> statement-breakpoint
CREATE TRIGGER company_pickups_initial BEFORE INSERT ON company_pickups
WHEN NEW.status!='scheduled' OR NEW.version!=1 OR NOT EXISTS(SELECT 1 FROM company_invoices i,json_each(i.windows) w WHERE i.id=NEW.invoice_id AND i.status='paid' AND json_extract(w.value,'$.date')=NEW.local_date AND json_extract(w.value,'$.startsAt')=NEW.starts_at AND json_extract(w.value,'$.endsAt')=NEW.ends_at AND json_extract(w.value,'$.grossMinor')=NEW.gross_minor AND json_extract(w.value,'$.companyMinor')=NEW.company_minor)
BEGIN SELECT RAISE(ABORT, 'billing_pickup_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER company_pickups_transition BEFORE UPDATE ON company_pickups
WHEN NEW.version!=OLD.version+1 OR json_array_length(NEW.history)!=json_array_length(OLD.history)+1
 OR NOT ((OLD.status='scheduled' AND NEW.status IN ('scheduled','completed','missed','cancelled')) OR (OLD.status='completed' AND NEW.status IN ('confirmed','disputed','missed','cancelled')) OR (OLD.status='disputed' AND NEW.status IN ('confirmed','missed','cancelled')) OR (OLD.status='missed' AND NEW.status='cancelled'))
 OR (NEW.status='cancelled' AND NOT EXISTS(SELECT 1 FROM company_invoices WHERE id=OLD.invoice_id AND status='void'))
 OR (NEW.status='confirmed' AND (NOT EXISTS(SELECT 1 FROM company_documents WHERE kind='pickup' AND target_id=OLD.id) OR NOT EXISTS(SELECT 1 FROM company_invoices i JOIN collection_providers p ON p.id=i.provider_id JOIN users u ON u.id=NEW.confirmed_by WHERE i.id=OLD.invoice_id AND i.status='paid' AND ((u.id=i.customer_id AND OLD.status='completed') OR (u.role='admin' AND u.id!=i.customer_id AND u.id!=p.owner_id AND u.id!=OLD.completed_by)))))
BEGIN SELECT RAISE(ABORT, 'billing_pickup_state'); END;
--> statement-breakpoint
CREATE TRIGGER company_payouts_initial BEFORE INSERT ON company_payouts
WHEN NEW.status!='requested' OR NEW.version!=1 OR typeof(NEW.amount_minor)!='integer' OR NEW.amount_minor<1 OR NEW.amount_minor>(COALESCE((SELECT SUM(j.company_minor) FROM company_pickups j JOIN company_invoices i ON i.id=j.invoice_id WHERE i.provider_id=NEW.provider_id AND i.status='paid' AND j.status='confirmed'),0)-COALESCE((SELECT SUM(amount_minor) FROM company_payouts WHERE provider_id=NEW.provider_id AND status IN ('requested','approved','sent','confirmed','disputed')),0))
 OR NOT EXISTS(SELECT 1 FROM collection_providers p JOIN users u ON u.id=p.owner_id WHERE p.id=NEW.provider_id AND p.owner_id=NEW.recipient_id AND p.status='approved' AND u.banned=0)
BEGIN SELECT RAISE(ABORT, 'billing_insufficient'); END;
--> statement-breakpoint
CREATE TRIGGER company_payouts_transition BEFORE UPDATE ON company_payouts
WHEN NEW.version!=OLD.version+1 OR json_array_length(NEW.history)!=json_array_length(OLD.history)+1
 OR NOT((OLD.status=NEW.status) OR (OLD.status='requested' AND NEW.status IN ('approved','rejected','cancelled')) OR (OLD.status='approved' AND NEW.status IN ('sent','cancelled')) OR (OLD.status='sent' AND NEW.status IN ('confirmed','disputed')) OR (OLD.status='confirmed' AND NEW.status='disputed') OR (OLD.status='disputed' AND NEW.status='confirmed'))
 OR (NEW.status='approved' AND OLD.status!='approved' AND (NEW.approved_by=OLD.created_by OR NEW.approved_by=OLD.recipient_id OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.approved_by AND role='admin' AND banned=0)))
 OR (NEW.status='sent' AND OLD.status!='sent' AND (OLD.status!='approved' OR NOT EXISTS(SELECT 1 FROM company_documents WHERE kind='payout' AND target_id=OLD.id) OR NEW.reference_key IS NULL OR NEW.method IS NULL OR NEW.paid_at IS NULL))
 OR (OLD.status IN ('sent','confirmed','disputed') AND (NEW.method IS NOT OLD.method OR NEW.provider IS NOT OLD.provider OR NEW.provider_key IS NOT OLD.provider_key OR NEW.reference IS NOT OLD.reference OR NEW.reference_key IS NOT OLD.reference_key OR NEW.paid_at IS NOT OLD.paid_at))
 OR (NEW.status IN ('confirmed','disputed') AND NEW.status!=OLD.status AND json_extract(NEW.history,'$[#-1].actorId')!=OLD.recipient_id)
BEGIN SELECT RAISE(ABORT, 'billing_payout_state'); END;
--> statement-breakpoint
CREATE TRIGGER company_payments_external_reference_insert BEFORE INSERT ON company_payments
WHEN (NEW.status='verified') AND (EXISTS(SELECT 1 FROM company_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL) OR EXISTS(SELECT 1 FROM fund_contributions o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='recorded') OR EXISTS(SELECT 1 FROM manual_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: monetary_reference'); END;
--> statement-breakpoint
CREATE TRIGGER company_payments_external_reference_update BEFORE UPDATE ON company_payments
WHEN (NEW.status='verified') AND (EXISTS(SELECT 1 FROM company_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL) OR EXISTS(SELECT 1 FROM fund_contributions o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='recorded') OR EXISTS(SELECT 1 FROM manual_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: monetary_reference'); END;
--> statement-breakpoint
CREATE TRIGGER company_payouts_external_reference_insert BEFORE INSERT ON company_payouts
WHEN (NEW.reference_key IS NOT NULL) AND (EXISTS(SELECT 1 FROM company_payments o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='verified') OR EXISTS(SELECT 1 FROM fund_contributions o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='recorded') OR EXISTS(SELECT 1 FROM manual_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: monetary_reference'); END;
--> statement-breakpoint
CREATE TRIGGER company_payouts_external_reference_update BEFORE UPDATE ON company_payouts
WHEN (NEW.reference_key IS NOT NULL) AND (EXISTS(SELECT 1 FROM company_payments o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='verified') OR EXISTS(SELECT 1 FROM fund_contributions o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='recorded') OR EXISTS(SELECT 1 FROM manual_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: monetary_reference'); END;
--> statement-breakpoint
CREATE TRIGGER fund_contributions_external_reference_insert BEFORE INSERT ON fund_contributions
WHEN (NEW.status='recorded') AND (EXISTS(SELECT 1 FROM company_payments o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='verified') OR EXISTS(SELECT 1 FROM company_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: monetary_reference'); END;
--> statement-breakpoint
CREATE TRIGGER fund_contributions_external_reference_update BEFORE UPDATE ON fund_contributions
WHEN (NEW.status='recorded') AND (EXISTS(SELECT 1 FROM company_payments o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='verified') OR EXISTS(SELECT 1 FROM company_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: monetary_reference'); END;
--> statement-breakpoint
CREATE TRIGGER manual_payouts_external_reference_insert BEFORE INSERT ON manual_payouts
WHEN (NEW.reference_key IS NOT NULL) AND (EXISTS(SELECT 1 FROM company_payments o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='verified') OR EXISTS(SELECT 1 FROM company_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: monetary_reference'); END;
--> statement-breakpoint
CREATE TRIGGER manual_payouts_external_reference_update BEFORE UPDATE ON manual_payouts
WHEN (NEW.reference_key IS NOT NULL) AND (EXISTS(SELECT 1 FROM company_payments o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.status='verified') OR EXISTS(SELECT 1 FROM company_payouts o WHERE o.method=NEW.method AND o.provider_key=NEW.provider_key AND o.reference_key=NEW.reference_key AND o.reference_key IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: monetary_reference'); END;
--> statement-breakpoint
CREATE TRIGGER company_documents_valid BEFORE INSERT ON company_documents
WHEN NOT((NEW.kind='payment' AND EXISTS(SELECT 1 FROM company_payments WHERE id=NEW.target_id AND status='reported')) OR (NEW.kind='payout' AND EXISTS(SELECT 1 FROM company_payouts WHERE id=NEW.target_id AND status='approved')) OR (NEW.kind='pickup' AND EXISTS(SELECT 1 FROM company_pickups WHERE id=NEW.target_id AND status='scheduled')))
 OR (SELECT COUNT(*) FROM company_documents WHERE kind=NEW.kind AND target_id=NEW.target_id)>=3
 OR EXISTS(SELECT 1 FROM company_documents d WHERE d.sha256=NEW.sha256 AND ((d.kind='payment' AND EXISTS(SELECT 1 FROM company_payments WHERE id=d.target_id AND status IN ('reported','verified'))) OR (d.kind='payout' AND EXISTS(SELECT 1 FROM company_payouts WHERE id=d.target_id AND status NOT IN ('rejected','cancelled'))) OR (d.kind='pickup' AND EXISTS(SELECT 1 FROM company_pickups WHERE id=d.target_id AND status!='cancelled'))))
 OR EXISTS(SELECT 1 FROM payment_proofs f JOIN manual_payouts p ON p.id=f.payout_id WHERE f.sha256=NEW.sha256 AND p.status!='cancelled')
BEGIN SELECT RAISE(ABORT, 'billing_document_reused'); END;
--> statement-breakpoint
CREATE TRIGGER company_documents_immutable BEFORE UPDATE ON company_documents
WHEN NEW.id IS NOT OLD.id OR NEW.kind IS NOT OLD.kind OR NEW.target_id IS NOT OLD.target_id OR NEW.uploaded_by IS NOT OLD.uploaded_by OR NEW.key IS NOT OLD.key OR NEW.sha256 IS NOT OLD.sha256 OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'billing_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER cleanup_proof_company_duplicate BEFORE INSERT ON payment_proofs
WHEN EXISTS(SELECT 1 FROM company_documents d WHERE d.sha256=NEW.sha256 AND ((d.kind='payment' AND EXISTS(SELECT 1 FROM company_payments WHERE id=d.target_id AND status IN ('reported','verified'))) OR (d.kind='payout' AND EXISTS(SELECT 1 FROM company_payouts WHERE id=d.target_id AND status NOT IN ('rejected','cancelled'))) OR (d.kind='pickup' AND EXISTS(SELECT 1 FROM company_pickups WHERE id=d.target_id AND status!='cancelled'))))
BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: evidence_hash'); END;
--> statement-breakpoint
CREATE TRIGGER collection_request_billing_lock BEFORE UPDATE ON collection_requests
WHEN NEW.status='cancelled' AND EXISTS(SELECT 1 FROM company_invoices WHERE request_id=OLD.id AND (status IN ('issued','company_accepted','accepted') OR (status='paid' AND CAST(json_extract(windows,'$[0].periodEndsAt') AS INTEGER)>unixepoch()*1000)))
BEGIN SELECT RAISE(ABORT, 'billing_cancel_first'); END;
--> statement-breakpoint
