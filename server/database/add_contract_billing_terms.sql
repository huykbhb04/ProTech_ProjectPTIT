-- Migration: billing terms shown on the tenant contract page.
-- payment_day    : day of month the tenant pays rent (1-28)
-- management_fee : monthly building management fee (0 = free)
-- internet_fee   : monthly internet/TV fee (0 = not included / free)
-- Safe to run via: node server/scripts/apply_contract_billing_terms.js (idempotent)

ALTER TABLE contracts
ADD COLUMN payment_day TINYINT UNSIGNED NOT NULL DEFAULT 5,
ADD COLUMN management_fee DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN internet_fee DECIMAL(12,2) NOT NULL DEFAULT 0;
