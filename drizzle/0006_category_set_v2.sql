-- Category set v2, agreed with Artyom 2026-11-03 (docs/DECISIONS.md "Новый набор категорий").
-- Keys change in place where the meaning carries over, so items and learned rules keep pointing at the same rows;
-- removed categories hand their items, rules and subcategories to the new home and are deleted.
-- Palette keys of removed sections stored as a section color move to the new key or a spare of the same hue.
UPDATE `categories` SET `color` = CASE `color`
  WHEN 'utilities' THEN 'housing' WHEN 'small' THEN 'things' WHEN 'clothes' THEN 'spare.rose' WHEN 'big' THEN 'spare.olive'
  WHEN 'sport' THEN 'spare.lime' WHEN 'haircut' THEN 'spare.coral' WHEN 'books' THEN 'spare.amber' ELSE `color` END;
--> statement-breakpoint
-- sections that become new sections
UPDATE `categories` SET `key` = 'things', `icon` = CASE `icon` WHEN '🛍️' THEN '📦' ELSE `icon` END WHERE `key` = 'small';
--> statement-breakpoint
UPDATE `categories` SET `key` = 'housing' WHERE `key` = 'utilities';
--> statement-breakpoint
UPDATE `categories` SET `icon` = '🏡' WHERE `key` = 'household' AND `icon` = '🧻';
--> statement-breakpoint
-- every section of the new set exists (a built-in one may have been deleted while unused)
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'food', 'Food', '🥩' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'food');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'cafe', 'Eating out', '🍔' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'cafe');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'housing', 'Housing', '🏠' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'housing');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'subs', 'Subscriptions', '🔗' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'subs');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'household', 'Home', '🏡' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'household');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'transport', 'Transport', '🚌' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'transport');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'health', 'Health and care', '💊' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'health');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'things', 'Things', '📦' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'things');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'fun', 'Leisure and hobbies', '🎉' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'fun');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'gifts', 'Gifts', '🎁' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'gifts');
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`) SELECT 'expense', 'other', 'Other', '💬' WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'other');
--> statement-breakpoint
-- sections that become subcategories: their own subcategories go to the new section first
UPDATE `categories` SET `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'things') WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'clothes');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'things.clothes', `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'things'), `icon` = CASE `icon` WHEN '🧦' THEN '👕' ELSE `icon` END WHERE `key` = 'clothes';
--> statement-breakpoint
UPDATE `categories` SET `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'fun') WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'books');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'fun.books', `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'fun') WHERE `key` = 'books';
--> statement-breakpoint
-- subcategories that change meaning
UPDATE `categories` SET `key` = 'subs.claude', `icon` = CASE `icon` WHEN '☁️' THEN '✳️' ELSE `icon` END WHERE `key` = 'subs.clouds';
--> statement-breakpoint
UPDATE `categories` SET `key` = 'health.doctors' WHERE `key` = 'health.general';
--> statement-breakpoint
UPDATE `categories` SET `key` = 'fun.games' WHERE `key` = 'fun.steam';
--> statement-breakpoint
-- Artyom's own "Специи" and "Аренда" become the built-in ones; LIKE folds case for Latin only, so the Cyrillic part
-- is matched by a lowercase middle of the word
UPDATE `categories` SET `key` = 'food.spices' WHERE `id` = (
  SELECT MIN(`id`) FROM `categories` WHERE `key` IS NULL AND `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'food')
    AND (`name` LIKE '%пец%' OR `name` LIKE '%прав%' OR `name` LIKE '%spice%')
);
--> statement-breakpoint
UPDATE `categories` SET `key` = 'housing.rent' WHERE `id` = (
  SELECT MIN(`id`) FROM `categories` WHERE `key` IS NULL AND `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'housing')
    AND (`name` LIKE '%ренд%' OR `name` LIKE '%rent%')
);
--> statement-breakpoint
-- new subcategories
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`)
SELECT p.`id`, 'expense', n.`key`, n.`name`, n.`icon`
FROM (
  SELECT 'food' AS `parent`, 'food.bread' AS `key`, 'Bread' AS `name`, '🍞' AS `icon`
  UNION ALL SELECT 'food', 'food.dairy', 'Dairy', '🍼'
  UNION ALL SELECT 'food', 'food.eggs', 'Eggs', '🥚'
  UNION ALL SELECT 'food', 'food.meat', 'Meat', '🍗'
  UNION ALL SELECT 'food', 'food.fish', 'Fish', '🐟'
  UNION ALL SELECT 'food', 'food.groats', 'Groats', '🌾'
  UNION ALL SELECT 'food', 'food.vegetables', 'Vegetables', '🍅'
  UNION ALL SELECT 'food', 'food.fruit', 'Fruit', '🍌'
  UNION ALL SELECT 'food', 'food.nuts', 'Nuts', '🥜'
  UNION ALL SELECT 'food', 'food.spices', 'Spices', '🧂'
  UNION ALL SELECT 'food', 'food.grocery', 'Pantry', '🫙'
  UNION ALL SELECT 'food', 'food.drinks', 'Drinks', '🧃'
  UNION ALL SELECT 'food', 'food.tea', 'Tea', '🌿'
  UNION ALL SELECT 'food', 'food.sweets', 'Sweets', '🍭'
  UNION ALL SELECT 'food', 'food.nosugar', 'Sugar-free snacks', '🍫'
  UNION ALL SELECT 'food', 'food.semis', 'Semis', '🥫'
  UNION ALL SELECT 'cafe', 'cafe.narxoz', 'Narxoz Canteen', '🎓'
  UNION ALL SELECT 'cafe', 'cafe.restaurants', 'Restaurants', '🍽️'
  UNION ALL SELECT 'cafe', 'cafe.fastfood', 'Fast food', '🍝'
  UNION ALL SELECT 'cafe', 'cafe.ready', 'Ready meals', '🥡'
  UNION ALL SELECT 'housing', 'housing.rent', 'Rent', '🔑'
  UNION ALL SELECT 'housing', 'housing.utilities', 'Utilities', '💡'
  UNION ALL SELECT 'housing', 'housing.internet', 'Internet', '🌐'
  UNION ALL SELECT 'subs', 'subs.claude', 'Claude', '✳️'
  UNION ALL SELECT 'subs', 'subs.yandex', 'Yandex Plus', '🎵'
  UNION ALL SELECT 'subs', 'subs.youtube', 'YouTube Premium', '▶️'
  UNION ALL SELECT 'household', 'household.chemicals', 'Cleaning', '🧽'
  UNION ALL SELECT 'household', 'household.bags', 'Bags', '🛍️'
  UNION ALL SELECT 'household', 'household.kitchen', 'Kitchen', '🍳'
  UNION ALL SELECT 'household', 'household.goods', 'Household goods', '🧻'
  UNION ALL SELECT 'household', 'household.furniture', 'Furniture', '🛋️'
  UNION ALL SELECT 'transport', 'transport.public', 'Bus and metro', '🚌'
  UNION ALL SELECT 'transport', 'transport.taxi', 'Taxi', '🚕'
  UNION ALL SELECT 'health', 'health.medicine', 'Medicine', '💊'
  UNION ALL SELECT 'health', 'health.doctors', 'Doctors', '🩺'
  UNION ALL SELECT 'health', 'health.care', 'Personal care', '🧴'
  UNION ALL SELECT 'things', 'things.clothes', 'Clothes', '👕'
  UNION ALL SELECT 'things', 'things.shoes', 'Shoes', '👟'
  UNION ALL SELECT 'things', 'things.electronics', 'Electronics', '🔌'
  UNION ALL SELECT 'things', 'things.gear', 'Gear', '🚲'
  UNION ALL SELECT 'things', 'things.misc', 'Accessories', '🧩'
  UNION ALL SELECT 'fun', 'fun.games', 'Games', '🎮'
  UNION ALL SELECT 'fun', 'fun.books', 'Books', '📖'
  UNION ALL SELECT 'fun', 'fun.events', 'Events', '🎟️'
) n
JOIN `categories` p ON p.`key` = n.`parent`
WHERE NOT EXISTS (SELECT 1 FROM `categories` c WHERE c.`key` = n.`key`);
--> statement-breakpoint
-- removed categories: items, learned rules and subcategories move, then the category goes
CREATE TEMP TABLE `category_merge` (`from_key` text NOT NULL, `to_key` text NOT NULL);
--> statement-breakpoint
INSERT INTO `category_merge` VALUES
  ('big', 'things'), ('sport', 'things.gear'), ('haircut', 'health'), ('health.hospital', 'health.doctors'),
  ('food.other', 'food'), ('cafe.other', 'cafe'), ('transport.other', 'transport');
--> statement-breakpoint
UPDATE `items` SET `category_id` = (
  SELECT t.`id` FROM `category_merge` m JOIN `categories` f ON f.`key` = m.`from_key` JOIN `categories` t ON t.`key` = m.`to_key`
  WHERE f.`id` = `items`.`category_id`
) WHERE `category_id` IN (SELECT f.`id` FROM `category_merge` m JOIN `categories` f ON f.`key` = m.`from_key`);
--> statement-breakpoint
UPDATE `category_rules` SET `category_id` = (
  SELECT t.`id` FROM `category_merge` m JOIN `categories` f ON f.`key` = m.`from_key` JOIN `categories` t ON t.`key` = m.`to_key`
  WHERE f.`id` = `category_rules`.`category_id`
) WHERE `category_id` IN (SELECT f.`id` FROM `category_merge` m JOIN `categories` f ON f.`key` = m.`from_key`);
--> statement-breakpoint
UPDATE `categories` SET `parent_id` = (
  SELECT t.`id` FROM `category_merge` m JOIN `categories` f ON f.`key` = m.`from_key` JOIN `categories` t ON t.`key` = m.`to_key`
  WHERE f.`id` = `categories`.`parent_id`
) WHERE `parent_id` IN (SELECT f.`id` FROM `category_merge` m JOIN `categories` f ON f.`key` = m.`from_key`);
--> statement-breakpoint
DELETE FROM `categories` WHERE `key` IN (SELECT `from_key` FROM `category_merge`);
--> statement-breakpoint
DROP TABLE `category_merge`;
--> statement-breakpoint
-- what was booked on "Коммуналка" itself is utilities now that rent and internet sit next to it
UPDATE `items` SET `category_id` = (SELECT `id` FROM `categories` WHERE `key` = 'housing.utilities')
WHERE `category_id` = (SELECT `id` FROM `categories` WHERE `key` = 'housing');
--> statement-breakpoint
UPDATE `category_rules` SET `category_id` = (SELECT `id` FROM `categories` WHERE `key` = 'housing.utilities')
WHERE `category_id` = (SELECT `id` FROM `categories` WHERE `key` = 'housing');
--> statement-breakpoint
-- the agreed names replace earlier renames of built-in categories; subcategories take their section's color
UPDATE `categories` SET `renamed` = false WHERE `key` IS NOT NULL;
--> statement-breakpoint
UPDATE `categories` SET `name` = CASE `key`
  WHEN 'cafe' THEN 'Eating out' WHEN 'housing' THEN 'Housing' WHEN 'household' THEN 'Home' WHEN 'health' THEN 'Health and care'
  WHEN 'things' THEN 'Things' WHEN 'fun' THEN 'Leisure and hobbies' WHEN 'things.clothes' THEN 'Clothes' WHEN 'fun.books' THEN 'Books'
  WHEN 'subs.claude' THEN 'Claude' WHEN 'health.doctors' THEN 'Doctors' WHEN 'fun.games' THEN 'Games'
  WHEN 'food.spices' THEN 'Spices' WHEN 'housing.rent' THEN 'Rent' ELSE `name` END
WHERE `key` IS NOT NULL;
--> statement-breakpoint
UPDATE `categories` SET `color` = NULL WHERE `parent_id` IS NOT NULL;
--> statement-breakpoint
UPDATE `categories` SET `sort_order` = CASE `key`
  WHEN 'food' THEN 0 WHEN 'cafe' THEN 1 WHEN 'housing' THEN 2 WHEN 'subs' THEN 3 WHEN 'household' THEN 4 WHEN 'transport' THEN 5
  WHEN 'health' THEN 6 WHEN 'things' THEN 7 WHEN 'fun' THEN 8 WHEN 'gifts' THEN 9 WHEN 'other' THEN 10
  WHEN 'food.bread' THEN 0 WHEN 'food.dairy' THEN 1 WHEN 'food.eggs' THEN 2 WHEN 'food.meat' THEN 3 WHEN 'food.fish' THEN 4
  WHEN 'food.groats' THEN 5 WHEN 'food.vegetables' THEN 6 WHEN 'food.fruit' THEN 7 WHEN 'food.nuts' THEN 8 WHEN 'food.spices' THEN 9
  WHEN 'food.grocery' THEN 10 WHEN 'food.drinks' THEN 11 WHEN 'food.tea' THEN 12 WHEN 'food.sweets' THEN 13 WHEN 'food.nosugar' THEN 14
  WHEN 'food.semis' THEN 15
  WHEN 'cafe.narxoz' THEN 0 WHEN 'cafe.restaurants' THEN 1 WHEN 'cafe.fastfood' THEN 2 WHEN 'cafe.ready' THEN 3
  WHEN 'housing.rent' THEN 0 WHEN 'housing.utilities' THEN 1 WHEN 'housing.internet' THEN 2
  WHEN 'subs.claude' THEN 0 WHEN 'subs.yandex' THEN 1 WHEN 'subs.youtube' THEN 2
  WHEN 'household.chemicals' THEN 0 WHEN 'household.bags' THEN 1 WHEN 'household.kitchen' THEN 2 WHEN 'household.goods' THEN 3
  WHEN 'household.furniture' THEN 4
  WHEN 'transport.public' THEN 0 WHEN 'transport.taxi' THEN 1
  WHEN 'health.medicine' THEN 0 WHEN 'health.doctors' THEN 1 WHEN 'health.care' THEN 2
  WHEN 'things.clothes' THEN 0 WHEN 'things.shoes' THEN 1 WHEN 'things.electronics' THEN 2 WHEN 'things.gear' THEN 3
  WHEN 'things.misc' THEN 4
  WHEN 'fun.games' THEN 0 WHEN 'fun.books' THEN 1 WHEN 'fun.events' THEN 2
  ELSE `sort_order` END
WHERE `kind` = 'expense' AND `key` IS NOT NULL;
--> statement-breakpoint
-- user's own categories under a section go after the built-in ones
UPDATE `categories` SET `sort_order` = 100 + `sort_order` WHERE `key` IS NULL AND `parent_id` IS NOT NULL;
