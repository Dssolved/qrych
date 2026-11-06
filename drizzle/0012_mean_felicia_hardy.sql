ALTER TABLE `transactions` ADD `counterparty` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `tags` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `title` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `places` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `parent_id` integer REFERENCES transactions(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `transactions_parent_idx` ON `transactions` (`parent_id`);