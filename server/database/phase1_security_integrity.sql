-- Phase 1 security/data-integrity migration.
-- Run after the existing billing and wallet-topup migrations.

-- Add completed without dropping legacy states from existing rows.
ALTER TABLE bookings
    MODIFY COLUMN status ENUM('pending', 'confirmed', 'completed', 'rejected', 'cancelled', 'renting', 'terminated', 'deposited')
    DEFAULT 'pending';

-- Tenant payment proofs need an explicit review state before landlord approval.
ALTER TABLE bills
    MODIFY COLUMN status ENUM('pending', 'confirmed', 'pending_approval', 'paid', 'overdue', 'cancelled')
    DEFAULT 'pending';

-- VNPay is a supported wallet top-up method in the application.
ALTER TABLE wallet_topups
    MODIFY COLUMN payment_method ENUM('vietqr', 'vnpay', 'momo') DEFAULT 'vietqr';

-- PRECHECK: resolve duplicate non-empty matched_bank_ref values before this step.
-- SELECT matched_bank_ref, COUNT(*) FROM wallet_topups
-- WHERE matched_bank_ref IS NOT NULL AND matched_bank_ref <> ''
-- GROUP BY matched_bank_ref HAVING COUNT(*) > 1;
UPDATE wallet_topups SET matched_bank_ref = NULL WHERE matched_bank_ref = '';

-- A bank transaction must credit at most one top-up. MySQL permits multiple NULLs,
-- so pending rows remain valid while matched references become unique.
ALTER TABLE wallet_topups
    ADD UNIQUE KEY uniq_wallet_topup_bank_ref (matched_bank_ref);

-- Useful indexes for ownership-scoped lookups.
ALTER TABLE buildings ADD INDEX idx_buildings_landlord (landlord_id);
ALTER TABLE rooms ADD INDEX idx_rooms_building_status (building_id, status);
ALTER TABLE room_listings ADD INDEX idx_room_listings_room_status (room_id, status);
ALTER TABLE bookings ADD INDEX idx_bookings_room_status (room_id, status);
ALTER TABLE contracts ADD INDEX idx_contracts_room_status (room_id, status);
ALTER TABLE bills ADD INDEX idx_bills_contract_month (contract_id, billing_month);
