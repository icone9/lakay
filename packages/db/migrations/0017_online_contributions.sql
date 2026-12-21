ALTER TABLE `payment_attempts` ADD `donor_name` text DEFAULT '' NOT NULL;--> statement-breakpoint
-- An 'online' (Icone Pay) contribution can only be inserted for a recorded attempt with the
-- same fund ('lakay' = operations), payer, amount and gateway order id. Not in the Drizzle snapshot.
CREATE TRIGGER fund_contributions_online_insert BEFORE INSERT ON fund_contributions
WHEN NEW.method='online' AND NOT EXISTS(SELECT 1 FROM payment_attempts a WHERE a.id=NEW.client_id AND a.purpose='contribution' AND a.target_id=COALESCE(NEW.campaign_id,'lakay') AND a.payer_id=NEW.recorded_by AND a.amount_minor=NEW.amount_minor AND a.order_id=NEW.reference AND a.status IN ('started','failed'))
BEGIN SELECT RAISE(ABORT, 'fund_online_invalid'); END;
