const db = require('../config/database');
const firebaseService = require('../services/firebaseService');

class Notification {
    static async create(userId, title, body, type) {
        const query = `
            INSERT INTO notifications (user_id, title, body, type, is_read)
            VALUES (?, ?, ?, ?, 0)
        `;
        const [result] = await db.execute(query, [userId, title, body, type]);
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
