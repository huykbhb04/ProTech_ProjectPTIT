const db = require('../config/database');
const firebaseService = require('../services/firebaseService');

class Notification {
    // `data` là chi tiết có cấu trúc (JSON) để giao diện mở popup khi bấm vào thông báo.
    static async create(userId, title, body, type, data = null) {
        const [result] = data === null
            ? await db.execute(
                'INSERT INTO notifications (user_id, title, body, type, is_read) VALUES (?, ?, ?, ?, 0)',
                [userId, title, body, type]
            )
            : await db.execute(
                'INSERT INTO notifications (user_id, title, body, type, data, is_read) VALUES (?, ?, ?, ?, ?, 0)',
                [userId, title, body, type, JSON.stringify(data)]
            );
        firebaseService.syncNotification(userId, {
            notiId: result.insertId,
            title,
            body,
            type,
        }).catch((err) => {
            console.error('[Notification] Firebase sync failed:', err.message);
        });
        return result.insertId;
    }

    static async getByUser(userId) {
        const query = `
            SELECT * FROM notifications 
            WHERE user_id = ? 
            ORDER BY created_at DESC 
            LIMIT 50
        `;
        const [rows] = await db.execute(query, [userId]);
        return rows;
    }

    // Một thông báo của chính người dùng; `data` luôn trả về dạng object (hoặc null).
    static async getById(notiId, userId) {
        const [rows] = await db.execute('SELECT * FROM notifications WHERE noti_id = ? AND user_id = ?', [notiId, userId]);
        const row = rows[0];
        if (!row) return null;
        if (typeof row.data === 'string') {
            try { row.data = JSON.parse(row.data); } catch { row.data = null; }
        }
        return row;
    }

    static async markAsRead(notiId, userId) {
        const query = 'UPDATE notifications SET is_read = 1 WHERE noti_id = ? AND user_id = ?';
        const [result] = await db.execute(query, [notiId, userId]);
        if (result.affectedRows > 0) {
            firebaseService.markNotificationRead(userId, notiId).catch((err) => {
                console.error('[Notification] Firebase markRead failed:', err.message);
            });
        }
        return result.affectedRows > 0;
    }

    static async markAllAsRead(userId) {
        const query = 'UPDATE notifications SET is_read = 1 WHERE user_id = ?';
        const [result] = await db.execute(query, [userId]);
        if (result.affectedRows > 0) {
            firebaseService.markAllNotificationsRead(userId).catch((err) => {
                console.error('[Notification] Firebase markAllRead failed:', err.message);
            });
        }
        return result.affectedRows > 0;
    }
}

module.exports = Notification;
