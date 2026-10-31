ALTER TABLE `categories` ADD `key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `categories_key_unique` ON `categories` (`key`);--> statement-breakpoint
ALTER TABLE `items` ADD `category_source` text;