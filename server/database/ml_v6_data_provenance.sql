-- V6 ML data ingestion and listing-price provenance migration.
-- This migration is additive: it keeps room_listings and all historical data intact.

SET @dbname = DATABASE();

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'price_type') = 0,
    'ALTER TABLE room_listings ADD COLUMN price_type ENUM(''asking'', ''negotiated'', ''actual'', ''unknown'') NOT NULL DEFAULT ''asking'' COMMENT ''Price semantics''',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'price_source') = 0,
    'ALTER TABLE room_listings ADD COLUMN price_source VARCHAR(80) NOT NULL DEFAULT ''landlord_input'' COMMENT ''Price provenance''',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'label_status') = 0,
    'ALTER TABLE room_listings ADD COLUMN label_status ENUM(''unverified'', ''verified'', ''rejected'') NOT NULL DEFAULT ''unverified'' COMMENT ''Training label status''',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'price_updated_at') = 0,
    'ALTER TABLE room_listings ADD COLUMN price_updated_at DATETIME NULL COMMENT ''Last price change''',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'label_observed_at') = 0,
    'ALTER TABLE room_listings ADD COLUMN label_observed_at DATETIME NULL COMMENT ''When price was verified''',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'dataset_added_at') = 0,
    'ALTER TABLE room_listings ADD COLUMN dataset_added_at DATETIME NULL COMMENT ''When accepted into dataset''',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'record_version') = 0,
    'ALTER TABLE room_listings ADD COLUMN record_version INT UNSIGNED NOT NULL DEFAULT 1 COMMENT ''Listing data version''',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS listing_price_history (
    history_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    listing_id INT NOT NULL,
    record_version INT UNSIGNED NOT NULL,
    old_price_vnd DECIMAL(12,2) NULL,
    new_price_vnd DECIMAL(12,2) NULL,
    price_type ENUM('asking', 'negotiated', 'actual', 'unknown') NOT NULL,
    price_source VARCHAR(80) NOT NULL,
    label_status ENUM('unverified', 'verified', 'rejected') NOT NULL,
    changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    changed_by_user_id INT NULL,
    reason VARCHAR(255) NULL,
    UNIQUE KEY uq_listing_version (listing_id, record_version),
    KEY idx_listing_changed_at (listing_id, changed_at),
    CONSTRAINT fk_price_history_listing FOREIGN KEY (listing_id)
        REFERENCES room_listings(listing_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS ml_dataset_records (
    dataset_record_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    listing_id INT NOT NULL,
    record_version INT UNSIGNED NOT NULL,
    dataset_added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    label_observed_at DATETIME NULL,
    label_status ENUM('unverified', 'verified', 'rejected') NOT NULL,
    quality_status ENUM('trusted', 'quarantine', 'rejected') NOT NULL DEFAULT 'quarantine',
    source VARCHAR(80) NOT NULL DEFAULT 'landlord_listing',
    source_url VARCHAR(1024) NULL,
    feature_snapshot JSON NOT NULL,
    target_price_vnd DECIMAL(12,2) NULL,
    UNIQUE KEY uq_dataset_listing_version (listing_id, record_version),
    KEY idx_dataset_quality_time (quality_status, dataset_added_at),
    CONSTRAINT fk_dataset_listing FOREIGN KEY (listing_id)
        REFERENCES room_listings(listing_id) ON DELETE RESTRICT
);
