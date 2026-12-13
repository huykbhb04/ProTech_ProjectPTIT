const db = require('../config/database');

class Monetization {
    // 1. Packages
    static async getAllPackages() {
        const [rows] = await db.execute('SELECT * FROM listing_packages WHERE is_active = TRUE');
        return rows;
    }

    static async getPackageById(packageId) {
        const [rows] = await db.execute('SELECT * FROM listing_packages WHERE package_id = ?', [packageId]);
        return rows[0];
    }

    // 2. Premium Services
    static async getAllPremiumServices() {
        const [rows] = await db.execute('SELECT * FROM premium_services WHERE is_active = TRUE');
        return rows;
    }

    static async getPremiumServiceById(serviceId) {
        const [rows] = await db.execute('SELECT * FROM premium_services WHERE service_id = ?', [serviceId]);
        return rows[0];
    }

    // 3. Wallet Balance
    static async getWalletBalance(userId) {
        const [rows] = await db.execute('SELECT wallet_balance FROM users WHERE user_id = ?', [userId]);
        return rows[0] ? rows[0].wallet_balance : 0;
    }

    static async updateWalletBalance(userId, amount) {
        await db.execute('UPDATE users SET wallet_balance = wallet_balance + ? WHERE user_id = ?', [amount, userId]);
    }

    // 4. Payments & Transactions
    static async createPayment(data) {
        const { userId, listingId, amount, paymentMethod, paymentType, referenceId, transactionRef, status } = data;
        const [result] = await db.execute(
            `INSERT INTO listing_payments 
            (user_id, listing_id, amount, payment_method, payment_type, reference_id, transaction_ref, status) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [userId, listingId || null, amount, paymentMethod, paymentType, referenceId || null, transactionRef || null, status || 'pending']
        );
        return result.insertId;
    }

    static async updatePaymentStatus(paymentId, status, transactionRef = null) {
        let query = 'UPDATE listing_payments SET status = ?';
        let params = [status];
        if (transactionRef) {
            query += ', transaction_ref = ?';
            params.push(transactionRef);
        }
        query += ' WHERE payment_id = ?';
        params.push(paymentId);
        await db.execute(query, params);
    }

    static async getPaymentHistory(userId) {
        const [rows] = await db.execute(
            `SELECT * FROM (
                SELECT p.payment_id, p.user_id, p.listing_id, p.amount, p.payment_method, p.payment_type,
                       p.reference_id, p.transaction_ref, p.status, p.created_at,
                       COALESCE(l.title, CONCAT('Listing #', p.listing_id)) AS listing_title
                FROM listing_payments p
                LEFT JOIN room_listings l ON p.listing_id = l.listing_id
                WHERE p.user_id = ?
                UNION ALL
                SELECT -t.topup_id AS payment_id, t.user_id, NULL AS listing_id, t.amount, t.payment_method,
                       'wallet_topup' AS payment_type, NULL AS reference_id, t.reference_code AS transaction_ref,
                       'completed' AS status, t.credited_at AS created_at,
                       'Nạp tiền vào ví' AS listing_title
                FROM wallet_topups t
                WHERE t.user_id = ? AND t.status = 'credited'
            ) combined
            ORDER BY created_at DESC`,
            [userId, userId]
        );
        return rows;
    }

    static async getPaymentHistoryPaginated(userId, { page = 1, limit = 10 } = {}) {
        const offset = (page - 1) * limit;
        // MySQL 8 rejects a number bound to LIMIT/OFFSET, so checked integers go into the SQL.
        const safeLimit = Math.max(parseInt(limit, 10) || 10, 1);
        const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

        const [countRows] = await db.execute(
            `SELECT (
                (SELECT COUNT(*) FROM listing_payments WHERE user_id = ?) +
                (SELECT COUNT(*) FROM wallet_topups WHERE user_id = ? AND status = 'credited')
            ) AS total`,
            [userId, userId]
        );
        const total = countRows[0]?.total || 0;

        const [rows] = await db.execute(
            `SELECT * FROM (
                SELECT p.payment_id, p.user_id, p.listing_id, p.amount, p.payment_method, p.payment_type,
                       p.reference_id, p.transaction_ref, p.status, p.created_at,
                       COALESCE(l.title, CONCAT('Listing #', p.listing_id)) AS listing_title
                FROM listing_payments p
                LEFT JOIN room_listings l ON p.listing_id = l.listing_id
                WHERE p.user_id = ?
                UNION ALL
                SELECT -t.topup_id AS payment_id, t.user_id, NULL AS listing_id, t.amount, t.payment_method,
                       'wallet_topup' AS payment_type, NULL AS reference_id, t.reference_code AS transaction_ref,
                       'completed' AS status, t.credited_at AS created_at,
                       'Nạp tiền vào ví' AS listing_title
                FROM wallet_topups t
                WHERE t.user_id = ? AND t.status = 'credited'
            ) combined
            ORDER BY created_at DESC
            LIMIT ${safeLimit} OFFSET ${safeOffset}`,
            [userId, userId]
        );

        return {
            history: rows,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }

    // 5. Apply Monetization to Listing
    static async applyPackageToListing(listingId, packageId, expiresAt) {
        await db.execute(
            'UPDATE room_listings SET package_id = ?, expires_at = ?, status = "active" WHERE listing_id = ?',
            [packageId, expiresAt, listingId]
        );
    }

    static async applyPremiumServiceToListing(listingId, serviceId, premiumUntil) {
        await db.execute(
            'UPDATE room_listings SET premium_service_id = ?, premium_until = ? WHERE listing_id = ?',
            [serviceId, premiumUntil, listingId]
        );
    }
}

module.exports = Monetization;
