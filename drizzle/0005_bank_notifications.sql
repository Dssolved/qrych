CREATE TABLE `bank_notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`uid` text NOT NULL,
	`package` text NOT NULL,
	`posted_at` text NOT NULL,
	`title` text,
	`text` text,
	`big_text` text,
	`lines` text,
	`sub_text` text,
	`created_at` text DEFAULT (datetime('now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bank_notifications_uid_unique` ON `bank_notifications` (`uid`);