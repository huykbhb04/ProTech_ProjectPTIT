-- Adds the 'pending_approval' state the bill-payment code already relies on
-- (Bill.submitPayment / Bill.approvePayment, billController.approvePayment).
-- Without this, submitPayment silently stores '' (non-strict sql_mode),
-- and approvePayment can never match the row again -- the bill gets stuck
-- forever between "tenant paid" and "landlord approved".
--
-- Scoped narrowly to `bills`: unlike phase1_security_integrity.sql, this does
-- NOT touch bookings.status (that file re-adds a 'deposited' state, which
-- conflicts with the deposit feature that was deliberately removed).

ALTER TABLE bills
    MODIFY COLUMN status ENUM('pending', 'confirmed', 'pending_approval', 'paid', 'overdue', 'cancelled')
    DEFAULT 'pending';
