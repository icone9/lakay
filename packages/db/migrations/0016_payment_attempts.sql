CREATE TABLE `payment_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`purpose` text NOT NULL,
	`target_id` text NOT NULL,
	`payer_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`target_version` integer NOT NULL,
	`checkout_url` text,
	`order_id` text,
	`status` text DEFAULT 'started' NOT NULL,
	`result_id` text,
	`note` text DEFAULT '' NOT NULL,
	`resolved_by` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`payer_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`resolved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_attempts_order_idx` ON `payment_attempts` (`order_id`) WHERE "payment_attempts"."order_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `payment_attempts_target_idx` ON `payment_attempts` (`purpose`,`target_id`,`status`);--> statement-breakpoint
CREATE INDEX `payment_attempts_status_idx` ON `payment_attempts` (`status`,`id`);--> statement-breakpoint
-- Online (Icone Pay) payments. Custom guards below are not represented in the Drizzle snapshot.
-- An 'online' payment can only be inserted for a recorded attempt with the same invoice,
-- payer, amount and gateway order id, and it is verified by the system (verified_by NULL)
-- without a receipt upload. Every other method keeps the independent-admin + receipt rule.
DROP TRIGGER company_payments_initial;
--> statement-breakpoint
CREATE TRIGGER company_payments_initial BEFORE INSERT ON company_payments
WHEN NEW.status!='reported' OR NEW.version!=1 OR NEW.verified_by IS NOT NULL OR NOT EXISTS(SELECT 1 FROM company_invoices WHERE id=NEW.invoice_id AND status='accepted' AND gross_minor=NEW.amount_minor)
 OR (SELECT COUNT(*) FROM company_payments WHERE invoice_id=NEW.invoice_id)>=10
 OR (NEW.method='online' AND NOT EXISTS(SELECT 1 FROM payment_attempts a WHERE a.id=NEW.client_id AND a.purpose='invoice' AND a.target_id=NEW.invoice_id AND a.payer_id=NEW.recorded_by AND a.amount_minor=NEW.amount_minor AND a.order_id=NEW.reference AND a.status IN ('started','failed')))
BEGIN SELECT RAISE(ABORT, 'billing_payment_invalid'); END;
--> statement-breakpoint
DROP TRIGGER company_payments_transition;
--> statement-breakpoint
CREATE TRIGGER company_payments_transition BEFORE UPDATE ON company_payments
WHEN NEW.version!=OLD.version+1 OR json_array_length(NEW.history)!=json_array_length(OLD.history)+1
 OR NOT((OLD.status='reported' AND NEW.status IN ('verified','rejected')) OR (OLD.status='verified' AND NEW.status='reversed' AND EXISTS(SELECT 1 FROM company_invoices WHERE id=OLD.invoice_id AND status='void')) OR (OLD.status='reported' AND NEW.status='reported'))
 OR (OLD.method!='online' AND NEW.status IN ('verified','rejected') AND (NEW.verified_by=OLD.recorded_by OR NOT EXISTS(SELECT 1 FROM users u JOIN company_invoices i ON i.id=OLD.invoice_id JOIN collection_providers p ON p.id=i.provider_id WHERE u.id=NEW.verified_by AND u.role='admin' AND u.banned=0 AND u.id!=i.customer_id AND u.id!=p.owner_id)))
 OR (OLD.method!='online' AND NEW.status='verified' AND (NOT EXISTS(SELECT 1 FROM company_documents WHERE kind='payment' AND target_id=OLD.id) OR EXISTS(SELECT 1 FROM company_documents WHERE kind='payment' AND target_id=OLD.id AND uploaded_by=NEW.verified_by)))
 OR (OLD.method='online' AND OLD.status='reported' AND NEW.status!='reported' AND (NEW.status!='verified' OR NEW.verified_by IS NOT NULL OR NOT EXISTS(SELECT 1 FROM payment_attempts a WHERE a.id=OLD.client_id AND a.order_id=OLD.reference AND a.status IN ('started','failed'))))
BEGIN SELECT RAISE(ABORT, 'billing_payment_state'); END;
