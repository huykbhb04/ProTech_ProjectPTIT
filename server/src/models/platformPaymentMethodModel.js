const db = require('../config/database');

const PROVIDERS = ['vietqr', 'vnpay', 'momo'];

// Payment methods the admin lets landlords use to pay the platform (wallet top-up).
class PlatformPaymentMethod {
    static async getAll() {
        const [rows] = await db.execute('SELECT * FROM platform_payment_methods ORDER BY sort_order ASC, method_id ASC');
        return rows;
    }

    static async getActive() {
        const [rows] = await db.execute('SELECT * FROM platform_payment_methods WHERE is_active = 1 ORDER BY sort_order ASC, method_id ASC');
        return rows;
    }

    static async getById(methodId) {
        const [rows] = await db.execute('SELECT * FROM platform_payment_methods WHERE method_id = ?', [methodId]);
        return rows[0] || null;
    }

    static async create({ provider, name, description, is_active, sort_order }) {
        const [result] = await db.execute(
            'INSERT INTO platform_payment_methods (provider, name, description, is_active, sort_order) VALUES (?, ?, ?, ?, ?)',
            [provider, name, description || null, is_active ? 1 : 0, sort_order]
        );
        return result.insertId;
    }

    static async update(methodId, { provider, name, description, is_active, sort_order }) {
        const [result] = await db.execute(
            'UPDATE platform_payment_methods SET provider = ?, name = ?, description = ?, is_active = ?, sort_order = ? WHERE method_id = ?',
            [provider, name, description || null, is_active ? 1 : 0, sort_order, methodId]
        );
        return result.affectedRows > 0;
    }

    static async setActive(methodId, isActive) {
        const [result] = await db.execute('UPDATE platform_payment_methods SET is_active = ? WHERE method_id = ?', [isActive ? 1 : 0, methodId]);
        return result.affectedRows > 0;
    }

    static async remove(methodId) {
        const [result] = await db.execute('DELETE FROM platform_payment_methods WHERE method_id = ?', [methodId]);
        return result.affectedRows > 0;
    }
}

PlatformPaymentMethod.PROVIDERS = PROVIDERS;
module.exports = PlatformPaymentMethod;
