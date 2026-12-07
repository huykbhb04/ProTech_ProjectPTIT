-- Phase 4-5: landlord-created contract drafts and online signatures.
-- Target: XAMPP/phpMyAdmin database `phongtro`.
-- Run after update_contract_schema.sql and add_contract_handover_fields.sql.
-- This migration is safe to run more than once.

USE phongtro;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts' AND COLUMN_NAME = 'tenant_id') > 0,
    'ALTER TABLE contracts MODIFY COLUMN tenant_id INT NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts' AND COLUMN_NAME = 'start_date') > 0,
    'ALTER TABLE contracts MODIFY COLUMN start_date DATE NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts' AND COLUMN_NAME = 'end_date') > 0,
    'ALTER TABLE contracts MODIFY COLUMN end_date DATE NULL',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts' AND COLUMN_NAME = 'building_id') = 0,
    'ALTER TABLE contracts ADD COLUMN building_id INT NULL AFTER room_id',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts' AND COLUMN_NAME = 'template_key') = 0,
    'ALTER TABLE contracts ADD COLUMN template_key VARCHAR(100) NULL AFTER contract_content',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts' AND COLUMN_NAME = 'landlord_signature_data') = 0,
    'ALTER TABLE contracts ADD COLUMN landlord_signature_data MEDIUMTEXT NULL AFTER landlord_signed_at',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts' AND COLUMN_NAME = 'tenant_signature_data') = 0,
    'ALTER TABLE contracts ADD COLUMN tenant_signature_data MEDIUMTEXT NULL AFTER tenant_signed_at',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE contracts c
JOIN rooms r ON r.room_id = c.room_id
SET c.building_id = r.building_id
WHERE c.building_id IS NULL;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts' AND INDEX_NAME = 'idx_contracts_building_status') = 0,
    'ALTER TABLE contracts ADD INDEX idx_contracts_building_status (building_id, status)',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contracts' AND INDEX_NAME = 'idx_contracts_room_tenant_status') = 0,
    'ALTER TABLE contracts ADD INDEX idx_contracts_room_tenant_status (room_id, tenant_id, status)',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_fk := (
    SELECT COUNT(*)
    FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'contracts'
      AND CONSTRAINT_NAME = 'fk_contract_building'
);
SET @sql := IF(
    @has_fk = 0,
    'ALTER TABLE contracts ADD CONSTRAINT fk_contract_building FOREIGN KEY (building_id) REFERENCES buildings(building_id) ON DELETE RESTRICT',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT 'Phase 4-5 contract migration completed' AS result;
