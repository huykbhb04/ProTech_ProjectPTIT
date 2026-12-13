-- Replaces the old OCR auto-verification with manual admin review: user uploads
-- the CCCD photo, an admin looks at it and approves/rejects from UserManagement.
ALTER TABLE users ADD COLUMN IF NOT EXISTS cccd_image_url VARCHAR(500) NULL AFTER identity_card_number;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_status ENUM('none','pending','rejected') NOT NULL DEFAULT 'none' AFTER cccd_image_url;
