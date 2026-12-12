-- Adds a real "has a window" flag on rooms, to back the Discover page's "Có cửa sổ" filter honestly.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS has_window TINYINT(1) NULL DEFAULT NULL COMMENT 'Có cửa sổ';

-- The room-creation form already collects "Sức chứa tối đa" (max_occupants) but the column never
-- existed on rooms (only on room_listings), so the value was silently dropped. Add it for real.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS max_occupants TINYINT UNSIGNED NULL DEFAULT NULL COMMENT 'Sức chứa tối đa';
