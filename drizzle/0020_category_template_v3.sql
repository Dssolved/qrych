-- Category template v3, agreed with Artyom 2026-12-04 (docs/CATEGORIES.md). What the user made stays: their own
-- categories, renamed built-ins, colors, order, archive. New built-ins come only where they never were (a deleted
-- built-in does not come back: none of these keys existed before), never under a deleted section, and an own
-- category of the same name in the same place takes the key instead of getting a twin («Алкоголь» of Andrey).
-- A fresh install (no operations yet) gets the template's order and the general subscriptions instead of the brands.

-- «Столовая Нархоза» becomes the general «Столовая»; the place goes to «Где» of its operations
UPDATE `categories` SET `key` = 'cafe.canteen', `name` = CASE WHEN `renamed` = 0 THEN 'Canteen' ELSE `name` END,
  `icon` = CASE `icon` WHEN '❌' THEN '🍲' ELSE `icon` END
WHERE `key` = 'cafe.narxoz' AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'cafe.canteen');
--> statement-breakpoint
UPDATE `transactions` SET `store_name` = 'Нархоз'
WHERE (`store_name` IS NULL OR trim(`store_name`) = '') AND `source` IN ('manual', 'mm', 'csv')
  AND `id` IN (SELECT `transaction_id` FROM `items` WHERE `category_id` = (SELECT `id` FROM `categories` WHERE `key` = 'cafe.canteen'));
--> statement-breakpoint
UPDATE `categories` SET `name` = 'Fish and seafood' WHERE `key` = 'food.fish' AND `renamed` = 0;
--> statement-breakpoint
UPDATE `categories` SET `name` = 'Vegetables and greens' WHERE `key` = 'food.vegetables' AND `renamed` = 0;
--> statement-breakpoint
UPDATE `categories` SET `name` = 'Fruit and berries' WHERE `key` = 'food.fruit' AND `renamed` = 0;
--> statement-breakpoint
UPDATE `categories` SET `name` = 'Tea and coffee' WHERE `key` = 'food.tea' AND `renamed` = 0;
--> statement-breakpoint
UPDATE `categories` SET `name` = 'Snacks' WHERE `key` = 'food.nosugar' AND `renamed` = 0;
--> statement-breakpoint
-- auto: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'auto', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` IS NULL AND `kind` = 'expense' OR `parent_id` IS NULL) AND trim(`name`) IN ('Автомобиль', 'автомобиль', 'Авто', 'авто', 'Машина', 'машина', 'Car', 'car') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT NULL, 'expense', 'auto', 'Car', '🚗', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` IS NULL AND `kind` = 'expense')
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto');
--> statement-breakpoint
-- kids: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'kids', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` IS NULL AND `kind` = 'expense' OR `parent_id` IS NULL) AND trim(`name`) IN ('Дети', 'дети', 'Ребёнок', 'Ребенок', 'Kids', 'kids', 'Children') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT NULL, 'expense', 'kids', 'Kids', '👶', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` IS NULL AND `kind` = 'expense')
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids');
--> statement-breakpoint
-- pets: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'pets', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` IS NULL AND `kind` = 'expense' OR `parent_id` IS NULL) AND trim(`name`) IN ('Питомцы', 'питомцы', 'Животные', 'животные', 'Pets', 'pets') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT NULL, 'expense', 'pets', 'Pets', '🐾', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` IS NULL AND `kind` = 'expense')
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets');
--> statement-breakpoint
-- edu: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'edu', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` IS NULL AND `kind` = 'expense' OR `parent_id` IS NULL) AND trim(`name`) IN ('Образование', 'образование', 'Учёба', 'Учеба', 'учёба', 'учеба', 'Education', 'education') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT NULL, 'expense', 'edu', 'Education', '📚', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` IS NULL AND `kind` = 'expense')
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu');
--> statement-breakpoint
-- finance: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'finance', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` IS NULL AND `kind` = 'expense' OR `parent_id` IS NULL) AND trim(`name`) IN ('Финансы', 'финансы', 'Finance', 'finance') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT NULL, 'expense', 'finance', 'Finance', '💳', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` IS NULL AND `kind` = 'expense')
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance');
--> statement-breakpoint
-- income.side: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'income.side', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'income' AND (`parent_id` IS NULL AND `kind` = 'income' OR `parent_id` IS NULL) AND trim(`name`) IN ('Подработка', 'подработка', 'Фриланс', 'фриланс', 'Side work', 'Freelance') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'income.side');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT NULL, 'income', 'income.side', 'Side work', '💼', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` IS NULL AND `kind` = 'income')
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'income.side');
--> statement-breakpoint
-- income.cashback: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'income.cashback', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'income' AND (`parent_id` IS NULL AND `kind` = 'income' OR `parent_id` IS NULL) AND trim(`name`) IN ('Кэшбэк', 'кэшбэк', 'Кешбэк', 'кешбэк', 'Кэшбек', 'Бонусы', 'Cashback', 'cashback') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'income.cashback');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT NULL, 'income', 'income.cashback', 'Cashback', '🪙', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` IS NULL AND `kind` = 'income')
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'income.cashback');
--> statement-breakpoint
-- income.sale: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'income.sale', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'income' AND (`parent_id` IS NULL AND `kind` = 'income' OR `parent_id` IS NULL) AND trim(`name`) IN ('Продажа вещей', 'продажа вещей', 'Продажа', 'продажа', 'Selling things') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'income.sale');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT NULL, 'income', 'income.sale', 'Selling things', '🏷️', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` IS NULL AND `kind` = 'income')
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'income.sale');
--> statement-breakpoint
-- food.alcohol: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'food.alcohol', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'food' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Алкоголь', 'алкоголь', 'Alcohol', 'alcohol') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'food.alcohol');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'food' AND `deleted` = 0), 'expense', 'food.alcohol', 'Alcohol', '🍷', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'food' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'food.alcohol') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'food' AND `deleted` = 0);
--> statement-breakpoint
-- cafe.coffee: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'cafe.coffee', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'cafe' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Кофе с собой', 'кофе с собой', 'Кофе', 'кофе', 'Кофейни', 'кофейни', 'Coffee', 'coffee') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'cafe.coffee');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'cafe' AND `deleted` = 0), 'expense', 'cafe.coffee', 'Coffee to go', '☕', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'cafe' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'cafe.coffee') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'cafe' AND `deleted` = 0);
--> statement-breakpoint
-- cafe.delivery: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'cafe.delivery', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'cafe' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Доставка еды', 'доставка еды', 'Доставка', 'доставка', 'Delivery') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'cafe.delivery');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'cafe' AND `deleted` = 0), 'expense', 'cafe.delivery', 'Food delivery', '🛵', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'cafe' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'cafe.delivery') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'cafe' AND `deleted` = 0);
--> statement-breakpoint
-- housing.mobile: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'housing.mobile', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'housing' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Мобильная связь', 'мобильная связь', 'Связь', 'связь', 'Телефон', 'Mobile') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'housing.mobile');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'housing' AND `deleted` = 0), 'expense', 'housing.mobile', 'Mobile', '📱', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'housing' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'housing.mobile') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'housing' AND `deleted` = 0);
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'subs' AND `deleted` = 0), 'expense', 'subs.music', 'Music and video', '🎵', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'subs' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'subs.music') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'subs' AND `deleted` = 0) AND NOT EXISTS (SELECT 1 FROM `transactions`);
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'subs' AND `deleted` = 0), 'expense', 'subs.apps', 'Apps and services', '📲', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'subs' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'subs.apps') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'subs' AND `deleted` = 0) AND NOT EXISTS (SELECT 1 FROM `transactions`);
--> statement-breakpoint
-- household.repair: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'household.repair', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'household' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Ремонт и инструменты', 'Ремонт', 'ремонт', 'Инструменты', 'Repair') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'household.repair');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'household' AND `deleted` = 0), 'expense', 'household.repair', 'Repair and tools', '🛠️', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'household' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'household.repair') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'household' AND `deleted` = 0);
--> statement-breakpoint
-- auto.fuel: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'auto.fuel', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Топливо', 'топливо', 'Бензин', 'бензин', 'Заправка', 'Fuel') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto.fuel');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0), 'expense', 'auto.fuel', 'Fuel', '⛽', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto.fuel') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0);
--> statement-breakpoint
-- auto.parking: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'auto.parking', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Парковка', 'парковка', 'Parking') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto.parking');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0), 'expense', 'auto.parking', 'Parking', '🅿️', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto.parking') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0);
--> statement-breakpoint
-- auto.service: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'auto.service', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Обслуживание и мойка', 'Обслуживание', 'обслуживание', 'Мойка', 'Service') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto.service');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0), 'expense', 'auto.service', 'Service and wash', '🔧', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto.service') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0);
--> statement-breakpoint
-- auto.insurance: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'auto.insurance', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Страховка и налог', 'Страховка', 'страховка', 'Insurance') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto.insurance');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0), 'expense', 'auto.insurance', 'Insurance and tax', '📄', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto.insurance') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'auto' AND `deleted` = 0);
--> statement-breakpoint
-- health.beauty: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'health.beauty', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'health' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Красота', 'красота', 'Стрижка', 'стрижка', 'Beauty') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'health.beauty');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'health' AND `deleted` = 0), 'expense', 'health.beauty', 'Beauty', '💇', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'health' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'health.beauty') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'health' AND `deleted` = 0);
--> statement-breakpoint
-- health.sport: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'health.sport', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'health' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Спорт и спортпит', 'Спорт', 'спорт', 'Спортпит', 'спортпит', 'Sport') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'health.sport');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'health' AND `deleted` = 0), 'expense', 'health.sport', 'Sport and supplements', '🏋️', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'health' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'health.sport') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'health' AND `deleted` = 0);
--> statement-breakpoint
-- kids.food: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'kids.food', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Детское питание', 'детское питание', 'Baby food') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids.food');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0), 'expense', 'kids.food', 'Baby food', '🥣', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids.food') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0);
--> statement-breakpoint
-- kids.diapers: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'kids.diapers', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Подгузники и уход', 'Подгузники', 'подгузники', 'Diapers') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids.diapers');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0), 'expense', 'kids.diapers', 'Diapers and care', '🧷', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids.diapers') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0);
--> statement-breakpoint
-- kids.toys: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'kids.toys', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Игрушки', 'игрушки', 'Toys') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids.toys');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0), 'expense', 'kids.toys', 'Toys', '🧸', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids.toys') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0);
--> statement-breakpoint
-- kids.school: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'kids.school', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Сад, школа, кружки', 'Школа', 'школа', 'Садик', 'Кружки', 'School') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids.school');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0), 'expense', 'kids.school', 'School and clubs', '🎒', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids.school') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'kids' AND `deleted` = 0);
--> statement-breakpoint
-- pets.food: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'pets.food', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Корм', 'корм', 'Pet food') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets.food');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0), 'expense', 'pets.food', 'Pet food', '🦴', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets.food') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0);
--> statement-breakpoint
-- pets.goods: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'pets.goods', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Товары для животных', 'товары для животных', 'Pet supplies') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets.goods');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0), 'expense', 'pets.goods', 'Pet supplies', '🧶', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets.goods') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0);
--> statement-breakpoint
-- pets.vet: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'pets.vet', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Ветеринар', 'ветеринар', 'Ветклиника', 'Vet') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets.vet');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0), 'expense', 'pets.vet', 'Vet', '🐕', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets.vet') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'pets' AND `deleted` = 0);
--> statement-breakpoint
-- edu.courses: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'edu.courses', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Курсы и учёба', 'Курсы', 'курсы', 'Courses') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu.courses');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0), 'expense', 'edu.courses', 'Courses', '🧑‍🏫', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu.courses') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0);
--> statement-breakpoint
-- edu.stationery: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'edu.stationery', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Канцелярия', 'канцелярия', 'Канцтовары', 'Stationery') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu.stationery');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0), 'expense', 'edu.stationery', 'Stationery', '✏️', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu.stationery') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0);
--> statement-breakpoint
-- edu.books: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'edu.books', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Учебники', 'учебники', 'Textbooks') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu.books');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0), 'expense', 'edu.books', 'Textbooks', '📕', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu.books') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'edu' AND `deleted` = 0);
--> statement-breakpoint
-- fun.travel: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'fun.travel', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'fun' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Путешествия', 'путешествия', 'Отпуск', 'отпуск', 'Поездки', 'Travel') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'fun.travel');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'fun' AND `deleted` = 0), 'expense', 'fun.travel', 'Travel', '✈️', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'fun' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'fun.travel') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'fun' AND `deleted` = 0);
--> statement-breakpoint
-- fun.hobby: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'fun.hobby', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'fun' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Хобби', 'хобби', 'Hobbies', 'Hobby') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'fun.hobby');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'fun' AND `deleted` = 0), 'expense', 'fun.hobby', 'Hobbies', '🎨', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'fun' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'fun.hobby') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'fun' AND `deleted` = 0);
--> statement-breakpoint
-- finance.fees: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'finance.fees', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Комиссии и переводы', 'Комиссии', 'комиссии', 'Комиссия', 'Fees') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance.fees');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0), 'expense', 'finance.fees', 'Fees', '🧾', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance.fees') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0);
--> statement-breakpoint
-- finance.loans: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'finance.loans', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Кредиты и рассрочка', 'Кредиты', 'кредиты', 'Кредит', 'Рассрочка', 'рассрочка', 'Loans') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance.loans');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0), 'expense', 'finance.loans', 'Loans and installments', '💸', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance.loans') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0);
--> statement-breakpoint
-- finance.taxes: an own category of that name takes the key — in its section, else a section of its own
UPDATE `categories` SET `key` = 'finance.taxes', `renamed` = 1
WHERE `id` = (SELECT `id` FROM `categories` WHERE `key` IS NULL AND `deleted` = 0 AND `kind` = 'expense' AND (`parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0) OR `parent_id` IS NULL) AND trim(`name`) IN ('Налоги и штрафы', 'Налоги', 'налоги', 'Штрафы', 'штрафы', 'Taxes') ORDER BY `parent_id` IS NULL, `id` LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance.taxes');
--> statement-breakpoint
INSERT INTO `categories` (`parent_id`, `kind`, `key`, `name`, `icon`, `sort_order`)
SELECT (SELECT `id` FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0), 'expense', 'finance.taxes', 'Taxes and fines', '🏛️', (SELECT coalesce(max(`sort_order`), -1) + 1 FROM `categories` WHERE `parent_id` = (SELECT `id` FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0))
WHERE NOT EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance.taxes') AND EXISTS (SELECT 1 FROM `categories` WHERE `key` = 'finance' AND `deleted` = 0);
--> statement-breakpoint
INSERT OR IGNORE INTO `category_rules` (`key`, `category_id`) SELECT 'type:beer', `category_id` FROM `category_rules` WHERE `key` = 'type:alcohol';
--> statement-breakpoint
INSERT OR IGNORE INTO `category_rules` (`key`, `category_id`) SELECT 'type:wine', `category_id` FROM `category_rules` WHERE `key` = 'type:alcohol';
--> statement-breakpoint
INSERT OR IGNORE INTO `category_rules` (`key`, `category_id`) SELECT 'type:spirits', `category_id` FROM `category_rules` WHERE `key` = 'type:alcohol';
--> statement-breakpoint
INSERT OR IGNORE INTO `category_rules` (`key`, `category_id`) SELECT 'type:coffee_drink', `category_id` FROM `category_rules` WHERE `key` = 'type:coffee';
--> statement-breakpoint
DELETE FROM `categories` WHERE `key` IN ('subs.claude', 'subs.yandex', 'subs.youtube') AND NOT EXISTS (SELECT 1 FROM `transactions`);
--> statement-breakpoint
UPDATE `categories` SET `sort_order` = CASE `key`
  WHEN 'food' THEN 0
  WHEN 'cafe' THEN 1
  WHEN 'housing' THEN 2
  WHEN 'subs' THEN 3
  WHEN 'household' THEN 4
  WHEN 'transport' THEN 5
  WHEN 'auto' THEN 6
  WHEN 'health' THEN 7
  WHEN 'things' THEN 8
  WHEN 'kids' THEN 9
  WHEN 'pets' THEN 10
  WHEN 'edu' THEN 11
  WHEN 'fun' THEN 12
  WHEN 'finance' THEN 13
  WHEN 'gifts' THEN 14
  WHEN 'other' THEN 15
  WHEN 'income.salary' THEN 0
  WHEN 'income.side' THEN 1
  WHEN 'income.scholarship' THEN 2
  WHEN 'income.family' THEN 3
  WHEN 'income.deposit' THEN 4
  WHEN 'income.cashback' THEN 5
  WHEN 'income.sale' THEN 6
  WHEN 'income.other' THEN 7
  WHEN 'food.bread' THEN 0
  WHEN 'food.dairy' THEN 1
  WHEN 'food.eggs' THEN 2
  WHEN 'food.meat' THEN 3
  WHEN 'food.fish' THEN 4
  WHEN 'food.groats' THEN 5
  WHEN 'food.vegetables' THEN 6
  WHEN 'food.fruit' THEN 7
  WHEN 'food.nuts' THEN 8
  WHEN 'food.spices' THEN 9
  WHEN 'food.grocery' THEN 10
  WHEN 'food.semis' THEN 11
  WHEN 'food.sweets' THEN 12
  WHEN 'food.nosugar' THEN 13
  WHEN 'food.drinks' THEN 14
  WHEN 'food.tea' THEN 15
  WHEN 'food.alcohol' THEN 16
  WHEN 'cafe.restaurants' THEN 0
  WHEN 'cafe.fastfood' THEN 1
  WHEN 'cafe.coffee' THEN 2
  WHEN 'cafe.canteen' THEN 3
  WHEN 'cafe.ready' THEN 4
  WHEN 'cafe.delivery' THEN 5
  WHEN 'housing.rent' THEN 0
  WHEN 'housing.utilities' THEN 1
  WHEN 'housing.internet' THEN 2
  WHEN 'housing.mobile' THEN 3
  WHEN 'subs.music' THEN 0
  WHEN 'subs.apps' THEN 1
  WHEN 'household.chemicals' THEN 0
  WHEN 'household.goods' THEN 1
  WHEN 'household.kitchen' THEN 2
  WHEN 'household.bags' THEN 3
  WHEN 'household.furniture' THEN 4
  WHEN 'household.repair' THEN 5
  WHEN 'transport.public' THEN 0
  WHEN 'transport.taxi' THEN 1
  WHEN 'transport.tickets' THEN 2
  WHEN 'auto.fuel' THEN 0
  WHEN 'auto.parking' THEN 1
  WHEN 'auto.service' THEN 2
  WHEN 'auto.insurance' THEN 3
  WHEN 'health.medicine' THEN 0
  WHEN 'health.doctors' THEN 1
  WHEN 'health.care' THEN 2
  WHEN 'health.beauty' THEN 3
  WHEN 'health.sport' THEN 4
  WHEN 'things.clothes' THEN 0
  WHEN 'things.shoes' THEN 1
  WHEN 'things.electronics' THEN 2
  WHEN 'things.gear' THEN 3
  WHEN 'things.misc' THEN 4
  WHEN 'kids.food' THEN 0
  WHEN 'kids.diapers' THEN 1
  WHEN 'kids.toys' THEN 2
  WHEN 'kids.school' THEN 3
  WHEN 'pets.food' THEN 0
  WHEN 'pets.goods' THEN 1
  WHEN 'pets.vet' THEN 2
  WHEN 'edu.courses' THEN 0
  WHEN 'edu.stationery' THEN 1
  WHEN 'edu.books' THEN 2
  WHEN 'fun.games' THEN 0
  WHEN 'fun.books' THEN 1
  WHEN 'fun.events' THEN 2
  WHEN 'fun.travel' THEN 3
  WHEN 'fun.hobby' THEN 4
  WHEN 'finance.fees' THEN 0
  WHEN 'finance.loans' THEN 1
  WHEN 'finance.taxes' THEN 2
  ELSE `sort_order` END
WHERE NOT EXISTS (SELECT 1 FROM `transactions`);
