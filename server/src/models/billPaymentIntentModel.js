const db = require('../config/database');

class BillPaymentIntent {
    static async create(data) {
        const { tenant_id, bill_ids, method, amount, reference_code, expires_at } = data;
        const [result] = await db.execute(
            `INSERT INTO bill_payment_intents (tenant_id, bill_ids, method, amount, reference_code, expires_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [tenant_id, JSON.stringify(bill_ids), method, amount, reference_code, expires_at || null]
        );
        return result.insertId;
    }

    static async findByReference(referenceCode) {
        const [rows] = await db.execute(
            'SELECT * FROM bill_payment_intents WHERE reference_code = ? LIMIT 1',
            [referenceCode]
        );
        return rows[0] || null;
    }

    static async getById(id) {
        const [rows] = await db.execute('SELECT * FROM bill_payment_intents WHERE intent_id = ? LIMIT 1', [id]);
        return rows[0] || null;
    }

    static async getPending(limit = 50) {
        // MySQL 8 rejects a number bound to LIMIT/OFFSET, so checked integers go into the SQL.
        const safeLimit = Math.max(parseInt(limit, 10) || 50, 1);
        const [rows] = await db.execute(
            `SELECT * FROM bill_payment_intents WHERE status IN ('pending', 'matched') ORDER BY created_at DESC LIMIT ${safeLimit}`
        );
        return rows;
    }

    static async markExpired(id) {
        await db.execute("UPDATE bill_payment_intents SET status = 'expired' WHERE intent_id = ?", [id]);
    }
}

module.exports = BillPaymentIntent;
