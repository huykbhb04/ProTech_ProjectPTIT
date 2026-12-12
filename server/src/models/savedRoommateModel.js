const db = require('../config/database');

class SavedRoommate {
    static async toggle(userId, targetUserId) {
        const [existing] = await db.execute(
            'SELECT 1 FROM saved_roommate_profiles WHERE user_id = ? AND target_user_id = ?',
            [userId, targetUserId]
        );

        if (existing.length > 0) {
            await db.execute(
                'DELETE FROM saved_roommate_profiles WHERE user_id = ? AND target_user_id = ?',
                [userId, targetUserId]
            );
            return { saved: false };
        }
        await db.execute(
            'INSERT INTO saved_roommate_profiles (user_id, target_user_id) VALUES (?, ?)',
            [userId, targetUserId]
        );
        return { saved: true };
    }

    static async getSavedIds(userId) {
        const [rows] = await db.execute(
            'SELECT target_user_id FROM saved_roommate_profiles WHERE user_id = ?',
            [userId]
        );
        return rows.map(row => row.target_user_id);
    }
}

module.exports = SavedRoommate;
