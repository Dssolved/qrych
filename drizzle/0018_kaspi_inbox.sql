ALTER TABLE `bank_notifications` ADD `state` text DEFAULT 'new' NOT NULL;--> statement-breakpoint
ALTER TABLE `bank_notifications` ADD `transaction_id` integer REFERENCES transactions(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `transactions` ADD `refund_of` integer REFERENCES transactions(id) ON DELETE cascade;
