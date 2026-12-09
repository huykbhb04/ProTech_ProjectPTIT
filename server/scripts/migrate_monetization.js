const fs = require('node:fs/promises');
const path = require('node:path');
const db = require('../src/config/database');

async function migrate() {
    const [tables] = await db.query(
        `SELECT TABLE_NAME AS name FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('listing_payments', 'banner_requests')`
    );
    if (tables.length !== 2) throw new Error('Initialize listing_payments and banner_requests before this migration.');

    const walletSchema = await fs.readFile(path.join(__dirname, '../database/update_wallet_topup_schema.sql'), 'utf8');
    await db.query(walletSchema);
    await db.query(`ALTER TABLE wallet_topups
                    MODIFY payment_method ENUM('vietqr', 'momo', 'vnpay') DEFAULT 'vietqr',
                    MODIFY qr_code_url VARCHAR(500) NULL`);

    const [indexes] = await db.query(
        `SELECT INDEX_NAME FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'wallet_topups'
           AND COLUMN_NAME = 'matched_bank_ref' AND NON_UNIQUE = 0
           AND SEQ_IN_INDEX = 1
           AND NOT EXISTS (
               SELECT 1 FROM information_schema.STATISTICS i
               WHERE i.TABLE_SCHEMA = DATABASE() AND i.TABLE_NAME = 'wallet_topups'
                 AND i.INDEX_NAME = STATISTICS.INDEX_NAME AND i.SEQ_IN_INDEX > 1
           )`
    );
    if (!indexes.length) {
        await db.query('ALTER TABLE wallet_topups ADD UNIQUE KEY uniq_wallet_topup_bank_ref (matched_bank_ref)');
    }

    // Keep existing values, including blank historical ENUM values, for manual reconciliation.
    await db.query(`ALTER TABLE listing_payments
                    MODIFY listing_id INT NULL,
                    MODIFY payment_type VARCHAR(50) NOT NULL,
                    MODIFY status VARCHAR(30) NOT NULL DEFAULT 'pending'`);
    await db.query("ALTER TABLE banner_requests MODIFY status VARCHAR(30) NOT NULL DEFAULT 'pending'");

    const [columns] = await db.query(
        `SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'banner_requests' AND COLUMN_NAME = 'start_date'`
    );
    if (!columns.length) await db.query('ALTER TABLE banner_requests ADD COLUMN start_date DATETIME NULL');
    console.log('Monetization schema migrated.');
}

migrate()
    .catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => db.end());
