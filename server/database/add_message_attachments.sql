-- Adds image/file attachment support to chat messages.
ALTER TABLE messages
    MODIFY kind ENUM('text', 'system', 'ai', 'image', 'file') NOT NULL DEFAULT 'text';

SET @has_attachment_url := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'attachment_url'
);
SET @sql := IF(@has_attachment_url = 0,
    'ALTER TABLE messages
        ADD COLUMN attachment_url VARCHAR(500) NULL AFTER body,
        ADD COLUMN attachment_name VARCHAR(255) NULL AFTER attachment_url,
        ADD COLUMN attachment_size INT NULL AFTER attachment_name,
        ADD COLUMN attachment_mime VARCHAR(100) NULL AFTER attachment_size',
    'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
