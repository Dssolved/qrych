-- Fixed spending (docs/DECISIONS.md «Статистика: обычный уровень, обязательные/повседневные, вариант А»):
-- the built-in Housing and Subscriptions sections start as fixed; the user can change it per section.
UPDATE `categories` SET `fixed` = 1 WHERE `key` IN ('housing', 'subs') AND `parent_id` IS NULL;
