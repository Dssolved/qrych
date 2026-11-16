-- Kaspi notifications collected before the Inbox existed are not shown there: only new ones from this version
-- (Artyom, 2026-11-16). A data migration: replayed when an older backup is restored (backup.ts DATA_MIGRATIONS).
UPDATE `bank_notifications` SET `state` = 'old' WHERE `state` = 'new';
