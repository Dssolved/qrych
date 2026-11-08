ALTER TABLE `items` ADD `tags` text;--> statement-breakpoint
UPDATE `items` SET `tags` = (
  SELECT json_group_array(value) FROM (
    SELECT j.value AS value FROM `transactions` t, json_each(t.`tags`) j WHERE t.`id` = `items`.`transaction_id`
    UNION
    SELECT j.value AS value FROM `transactions` t JOIN `transactions` p ON p.`id` = t.`parent_id`, json_each(p.`tags`) j WHERE t.`id` = `items`.`transaction_id`
  )
);--> statement-breakpoint
UPDATE `items` SET `tags` = NULL WHERE `tags` = '[]';--> statement-breakpoint
ALTER TABLE `transactions` DROP COLUMN `tags`;
