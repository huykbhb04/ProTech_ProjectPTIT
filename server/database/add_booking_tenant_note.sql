-- Adds a tenant-supplied note field for viewing booking requests
-- (separate from landlord_notes, which the landlord sets when confirming).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS tenant_note TEXT NULL AFTER lead_person_phone;
