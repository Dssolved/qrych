CREATE TABLE `products` (
	`ntin` text PRIMARY KEY NOT NULL,
	`name` text,
	`tnved` text,
	`categories` text,
	`type` text,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`checked_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `items` ADD `type` text;