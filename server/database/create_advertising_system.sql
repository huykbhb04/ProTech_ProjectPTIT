-- Migration: advertising and monetization schema
-- Run in XAMPP phpMyAdmin against the application database.
-- This migration is intentionally rerunnable and does not delete existing data.

SET @db_name = DATABASE();

-- Wallet balance used by paid listing and advertising transactions.
SET @sql = IF(
    EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'users' AND COLUMN_NAME = 'wallet_balance'
    ),
    'SELECT 1',
    'ALTER TABLE users ADD COLUMN wallet_balance DECIMAL(15,2) NOT NULL DEFAULT 0 AFTER reputation_score'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Monetizable listing fields used by the landlord listing and payment flows.
SET @sql = IF(
    EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'category_id'),
    'SELECT 1', 'ALTER TABLE room_listings ADD COLUMN category_id INT NULL AFTER description'
); PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(
    EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'package_id'),
    'SELECT 1', 'ALTER TABLE room_listings ADD COLUMN package_id INT NULL AFTER is_featured'
); PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(
    EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'expires_at'),
    'SELECT 1', 'ALTER TABLE room_listings ADD COLUMN expires_at DATETIME NULL AFTER package_id'
); PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(
    EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'premium_service_id'),
    'SELECT 1', 'ALTER TABLE room_listings ADD COLUMN premium_service_id INT NULL AFTER expires_at'
); PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(
    EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'premium_until'),
    'SELECT 1', 'ALTER TABLE room_listings ADD COLUMN premium_until DATETIME NULL AFTER premium_service_id'
); PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS listing_packages (
    package_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    duration_days INT NOT NULL,
    price DECIMAL(15,2) NOT NULL DEFAULT 0,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_listing_packages_active (is_active)
);

CREATE TABLE IF NOT EXISTS premium_services (
    service_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    badge_type VARCHAR(50) NOT NULL,
    price_per_day DECIMAL(15,2) NOT NULL DEFAULT 0,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_premium_services_badge_type (badge_type),
    INDEX idx_premium_services_active (is_active)
);

CREATE TABLE IF NOT EXISTS listing_payments (
    payment_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    listing_id INT NULL,
    amount DECIMAL(15,2) NOT NULL,
    payment_method VARCHAR(30) NOT NULL,
    payment_type VARCHAR(50) NOT NULL,
    reference_id VARCHAR(100) NULL,
    transaction_ref VARCHAR(100) NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (listing_id) REFERENCES room_listings(listing_id) ON DELETE SET NULL,
    INDEX idx_listing_payments_user (user_id, created_at),
    INDEX idx_listing_payments_listing (listing_id, created_at),
    INDEX idx_listing_payments_status (status),
    UNIQUE KEY uq_listing_payments_transaction_ref (transaction_ref)
);

CREATE TABLE IF NOT EXISTS banner_requests (
    request_id INT AUTO_INCREMENT PRIMARY KEY,
    landlord_id INT NOT NULL,
    listing_id INT NOT NULL,
    type VARCHAR(50) NOT NULL,
    image_url TEXT NOT NULL,
    fee_paid DECIMAL(15,2) NOT NULL DEFAULT 0,
    duration_days INT NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    display_style VARCHAR(50) NOT NULL DEFAULT 'default',
    priority INT NOT NULL DEFAULT 0,
    views INT NOT NULL DEFAULT 0,
    start_date DATETIME NULL,
    end_date DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (landlord_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (listing_id) REFERENCES room_listings(listing_id) ON DELETE CASCADE,
    INDEX idx_banner_requests_status (status, end_date),
    INDEX idx_banner_requests_landlord (landlord_id, created_at),
    INDEX idx_banner_requests_listing (listing_id, status)
);

SET @sql = IF(
    EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'banner_requests' AND COLUMN_NAME = 'views'),
    'SELECT 1', 'ALTER TABLE banner_requests ADD COLUMN views INT NOT NULL DEFAULT 0 AFTER priority'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Seed only when no service with the type exists; admins can edit prices later.
INSERT INTO premium_services (name, badge_type, price_per_day, description, is_active)
SELECT 'Banner trang chủ', 'home_banner', 50000, 'Hiển thị tin tại vị trí banner trang chủ', TRUE
WHERE NOT EXISTS (SELECT 1 FROM premium_services WHERE badge_type = 'home_banner');
INSERT INTO premium_services (name, badge_type, price_per_day, description, is_active)
SELECT 'Banner sidebar', 'sidebar_banner', 20000, 'Hiển thị tin tại khu vực sidebar', TRUE
WHERE NOT EXISTS (SELECT 1 FROM premium_services WHERE badge_type = 'sidebar_banner');
