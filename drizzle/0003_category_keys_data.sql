-- Keys for built-in categories (translation + keyword dictionary), new income set.
UPDATE `categories` SET `key` = 'food' WHERE `kind` = 'expense' AND `name` = 'Food' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.bread' WHERE `kind` = 'expense' AND `name` = 'Bread' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.dairy' WHERE `kind` = 'expense' AND `name` = 'Dairy products' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.eggs' WHERE `kind` = 'expense' AND `name` = 'Eggs' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.meat' WHERE `kind` = 'expense' AND `name` = 'Meat' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.groats' WHERE `kind` = 'expense' AND `name` = 'Groats' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.drinks' WHERE `kind` = 'expense' AND `name` = 'Drinks' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.tea' WHERE `kind` = 'expense' AND `name` = 'Tea' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.nosugar' WHERE `kind` = 'expense' AND `name` = 'No sugar snacks' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.sweets' WHERE `kind` = 'expense' AND `name` = 'Sweets' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.fruit' WHERE `kind` = 'expense' AND `name` = 'Fruit' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.vegetables' WHERE `kind` = 'expense' AND `name` = 'Vegetables' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.nuts' WHERE `kind` = 'expense' AND `name` = 'Dried fruit and nuts' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.semis' WHERE `kind` = 'expense' AND `name` = 'Semis' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'food.other' WHERE `kind` = 'expense' AND `name` = 'Other' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'cafe' WHERE `kind` = 'expense' AND `name` = 'Canteen/cafe/fast food' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'cafe.fastfood' WHERE `kind` = 'expense' AND `name` = 'Fast-food' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Canteen/cafe/fast food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'cafe.narxoz' WHERE `kind` = 'expense' AND `name` = 'Narxoz Canteen' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Canteen/cafe/fast food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'cafe.ready' WHERE `kind` = 'expense' AND `name` = 'Ready meals' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Canteen/cafe/fast food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'cafe.other' WHERE `kind` = 'expense' AND `name` = 'Other' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Canteen/cafe/fast food');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'transport' WHERE `kind` = 'expense' AND `name` = 'Transport' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'transport.public' WHERE `kind` = 'expense' AND `name` = 'Bus/Metro' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Transport');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'transport.taxi' WHERE `kind` = 'expense' AND `name` = 'Taxi' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Transport');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'transport.other' WHERE `kind` = 'expense' AND `name` = 'Other' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Transport');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'small' WHERE `kind` = 'expense' AND `name` = 'Small purchases' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'fun' WHERE `kind` = 'expense' AND `name` = 'Entertainments' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'fun.steam' WHERE `kind` = 'expense' AND `name` = 'Steam' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Entertainments');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'household' WHERE `kind` = 'expense' AND `name` = 'Household goods' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'subs' WHERE `kind` = 'expense' AND `name` = 'Subscriptions' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'subs.clouds' WHERE `kind` = 'expense' AND `name` = 'Clouds' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Subscriptions');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'subs.yandex' WHERE `kind` = 'expense' AND `name` = 'Yandex Plus' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Subscriptions');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'subs.youtube' WHERE `kind` = 'expense' AND `name` = 'YouTube Premium' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Subscriptions');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'clothes' WHERE `kind` = 'expense' AND `name` = 'Clothes/shoes' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'big' WHERE `kind` = 'expense' AND `name` = 'Big purchases' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'health' WHERE `kind` = 'expense' AND `name` = 'Health' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'health.general' WHERE `kind` = 'expense' AND `name` = 'Health' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Health');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'health.hospital' WHERE `kind` = 'expense' AND `name` = 'Hospital' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Health');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'health.medicine' WHERE `kind` = 'expense' AND `name` = 'Medicine' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Health');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'health.care' WHERE `kind` = 'expense' AND `name` = 'Care products' AND `parent_id` = (SELECT `id` FROM `categories` WHERE `kind` = 'expense' AND `parent_id` IS NULL AND `name` = 'Health');
--> statement-breakpoint
UPDATE `categories` SET `key` = 'gifts' WHERE `kind` = 'expense' AND `name` = 'Gifts' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'sport' WHERE `kind` = 'expense' AND `name` = 'Sport' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'utilities' WHERE `kind` = 'expense' AND `name` = 'Municipal services' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'haircut' WHERE `kind` = 'expense' AND `name` = 'Haircut' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'books' WHERE `kind` = 'expense' AND `name` = 'Books' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'other' WHERE `kind` = 'expense' AND `name` = 'Other' AND `parent_id` IS NULL;
--> statement-breakpoint
UPDATE `categories` SET `key` = 'income.salary', `name` = 'Salary', `icon` = '💰', `sort_order` = 0 WHERE `kind` = 'income' AND `parent_id` IS NULL AND `name` = 'Salary';
--> statement-breakpoint
UPDATE `categories` SET `key` = 'income.scholarship', `name` = 'Scholarship', `icon` = '🎓', `sort_order` = 1 WHERE `kind` = 'income' AND `parent_id` IS NULL AND `name` = 'Gifts';
--> statement-breakpoint
UPDATE `categories` SET `key` = 'income.other', `sort_order` = 3 WHERE `kind` = 'income' AND `parent_id` IS NULL AND `name` = 'Other';
--> statement-breakpoint
INSERT INTO `categories` (`kind`, `key`, `name`, `icon`, `sort_order`) VALUES ('income', 'income.deposit', 'Deposit', '🏦', 2);
--> statement-breakpoint
UPDATE `items` SET `category_source` = 'user' WHERE `category_id` IS NOT NULL;
