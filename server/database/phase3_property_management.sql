-- Phase 3: archive buildings without deleting historical data.
-- XAMPP/phpMyAdmin migration for database `phongtro`.
-- Run this file once. It is safe to re-run when the column/index already exists.

USE phongtro;

SET @has_archived_at := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'buildings'
      AND COLUMN_NAME = 'archived_at'
);
SET @sql := IF(
    @has_archived_at = 0,
    'ALTER TABLE buildings ADD COLUMN archived_at DATETIME NULL AFTER total_floors',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_archive_index := (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'buildings'
      AND INDEX_NAME = 'idx_buildings_landlord_archived'
);
SET @sql := IF(
    @has_archive_index = 0,
    'ALTER TABLE buildings ADD INDEX idx_buildings_landlord_archived (landlord_id, archived_at)',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
