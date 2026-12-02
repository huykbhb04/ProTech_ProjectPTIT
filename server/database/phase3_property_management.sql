-- Phase 3: archive buildings without deleting their historical data.
ALTER TABLE buildings
    ADD COLUMN archived_at DATETIME NULL AFTER total_floors,
    ADD INDEX idx_buildings_landlord_archived (landlord_id, archived_at);
