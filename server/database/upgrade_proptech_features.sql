-- Migration: Upgrade Smart PropTech features for ML and Listing sync
-- Safe migration script

-- 1. Upgrade rooms table
SET @dbname = DATABASE();

-- Add columns to rooms if not exists
SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'bedrooms') = 0,
    'ALTER TABLE rooms ADD COLUMN bedrooms TINYINT UNSIGNED NULL DEFAULT NULL COMMENT "Số phòng ngủ"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'bathrooms') = 0,
    'ALTER TABLE rooms ADD COLUMN bathrooms TINYINT UNSIGNED NULL DEFAULT NULL COMMENT "Số phòng tắm/WC"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'has_ac') = 0,
    'ALTER TABLE rooms ADD COLUMN has_ac TINYINT(1) NULL DEFAULT NULL COMMENT "Có điều hòa"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'has_water_heater') = 0,
    'ALTER TABLE rooms ADD COLUMN has_water_heater TINYINT(1) NULL DEFAULT NULL COMMENT "Có bình nóng lạnh"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'has_parking') = 0,
    'ALTER TABLE rooms ADD COLUMN has_parking TINYINT(1) NULL DEFAULT NULL COMMENT "Có chỗ để xe"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'has_wifi') = 0,
    'ALTER TABLE rooms ADD COLUMN has_wifi TINYINT(1) NULL DEFAULT NULL COMMENT "Có wifi/internet"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'has_balcony') = 0,
    'ALTER TABLE rooms ADD COLUMN has_balcony TINYINT(1) NULL DEFAULT NULL COMMENT "Có ban công"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'has_private_bathroom') = 0,
    'ALTER TABLE rooms ADD COLUMN has_private_bathroom TINYINT(1) NULL DEFAULT NULL COMMENT "Có WC riêng"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'rooms' AND COLUMN_NAME = 'has_elevator') = 0,
    'ALTER TABLE rooms ADD COLUMN has_elevator TINYINT(1) NULL DEFAULT NULL COMMENT "Có thang máy"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Upgrade buildings table
SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'buildings' AND COLUMN_NAME = 'district') = 0,
    'ALTER TABLE buildings ADD COLUMN district VARCHAR(100) NULL DEFAULT NULL COMMENT "Quận/Huyện"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'buildings' AND COLUMN_NAME = 'ward') = 0,
    'ALTER TABLE buildings ADD COLUMN ward VARCHAR(100) NULL DEFAULT NULL COMMENT "Phường/Xã"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'buildings' AND COLUMN_NAME = 'has_elevator') = 0,
    'ALTER TABLE buildings ADD COLUMN has_elevator TINYINT(1) NULL DEFAULT NULL COMMENT "Có thang máy"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'buildings' AND COLUMN_NAME = 'building_age') = 0,
    'ALTER TABLE buildings ADD COLUMN building_age INT NULL DEFAULT NULL COMMENT "Tuổi tòa nhà (năm)"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Upgrade room_listings table
SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'property_type') = 0,
    'ALTER TABLE room_listings ADD COLUMN property_type VARCHAR(50) NULL DEFAULT "Phòng trọ" COMMENT "Loại hình BĐS"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'furniture_level') = 0,
    'ALTER TABLE room_listings ADD COLUMN furniture_level VARCHAR(50) NULL DEFAULT "Nội thất cơ bản" COMMENT "Mức độ nội thất"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @query = (SELECT IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'room_listings' AND COLUMN_NAME = 'deposit_months') = 0,
    'ALTER TABLE room_listings ADD COLUMN deposit_months DECIMAL(3,1) NULL DEFAULT 1.0 COMMENT "Số tháng cọc"',
    'SELECT 1'
));
PREPARE stmt FROM @query; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. Standardize buildings.type to 4 official Vietnamese types
UPDATE buildings SET type = CASE 
    WHEN type IN ('apartment', 'can ho', 'chung cu', 'Căn hộ', 'Chung cư') THEN 'Căn hộ chung cư'
    WHEN type IN ('mini_apartment', 'ccmn', 'can ho mini', 'chung cu mini', 'Căn hộ mini', 'Chung cư mini') THEN 'Căn hộ mini'
    WHEN type IN ('house', 'nha rieng', 'nha nguyen can', 'Nhà riêng', 'Nhà nguyên căn') THEN 'Nhà nguyên căn'
    ELSE 'Phòng trọ'
END
WHERE type IS NOT NULL;
