-- Categories for the Money Manager import (docs/DECISIONS.md "Импорт из Money Manager"): train and plane
-- tickets under Transport, money from family as an income. Idempotent: an existing key is left alone.
UPDATE `categories` SET `sort_order` = `sort_order` + 1
WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'transport') AND `sort_order` >= 2
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'transport.tickets');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT p.`id`, 'expense', 'transport.tickets', 'Tickets', '🎫', 2 FROM `categories` p
WHERE p.`key` = 'transport' AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'transport.tickets');
--> statement-breakpoint
UPDATE `categories` SET `sort_order` = `sort_order` + 1
WHERE `kind` = 'income' AND `parent_id` IS NULL AND `sort_order` >= 2
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'income.family');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`, `sort_order`)
SELECT 'income', 'income.family', 'From family', '👪', 2
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'income.family');
