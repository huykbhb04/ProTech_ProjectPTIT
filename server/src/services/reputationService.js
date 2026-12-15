const db = require('../config/database');
const Notification = require('../models/notificationModel');

const MAX_SCORE = 100;
// Không vi phạm thêm trong RECOVERY_DAYS ngày thì được hồi RECOVERY_POINTS điểm.
const RECOVERY_DAYS = 30;
const RECOVERY_POINTS = 5;

// Đổi điểm uy tín của một người dùng và ghi lịch sử. Điểm không xuống dưới 0; hồi điểm không
// đẩy điểm vượt 100 (điểm đang cao hơn 100 thì giữ nguyên). Truyền `connection` để chạy trong
// giao dịch của nơi gọi (khóa dòng người dùng để hai lần trừ cùng lúc không đè nhau).
async function applyChange(userId, delta, { source, reason, refId = null, adminId = null, connection = null }) {
    const conn = connection || await db.getConnection();
    try {
        if (!connection) await conn.beginTransaction();

        const [[user]] = await conn.execute('SELECT reputation_score FROM users WHERE user_id = ? FOR UPDATE', [userId]);
        if (!user) throw new Error('Người dùng không tồn tại.');

        const current = Number(user.reputation_score ?? MAX_SCORE);
        let target = current + delta;
        if (delta > 0) target = Math.min(target, Math.max(MAX_SCORE, current));
        else target = Math.max(target, 0);
        const applied = target - current;

        if (applied !== 0) {
            await conn.execute('UPDATE users SET reputation_score = ? WHERE user_id = ?', [target, userId]);
            await conn.execute(
                'INSERT INTO reputation_logs (user_id, change_points, score_after, source, reason, ref_id, admin_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [userId, applied, target, source, String(reason).slice(0, 255), refId, adminId]
            );
        }
        if (!connection) await conn.commit();
        return { applied, scoreBefore: current, scoreAfter: target };
    } catch (error) {
        if (!connection) await conn.rollback().catch(() => {});
        throw error;
    } finally {
        if (!connection) conn.release();
    }
}

// Thời điểm tính mốc hồi điểm: lần trừ điểm gần nhất hoặc lần hồi tự động gần nhất.
const ANCHOR_SQL = `(SELECT MAX(l.created_at) FROM reputation_logs l
                     WHERE l.user_id = u.user_id AND (l.change_points < 0 OR l.source = 'auto_recovery'))`;

// Chủ trọ đang dưới 100 điểm, không còn khiếu nại chờ xử lý, và đủ RECOVERY_DAYS ngày kể từ mốc gần nhất.
async function runAutoRecovery() {
    const [rows] = await db.execute(
        `SELECT u.user_id, ${ANCHOR_SQL} AS anchor
         FROM users u
         WHERE u.role = 'landlord' AND u.reputation_score < ?
           AND NOT EXISTS (SELECT 1 FROM landlord_complaints c WHERE c.landlord_id = u.user_id AND c.status = 'pending')
         HAVING anchor IS NOT NULL AND anchor <= DATE_SUB(NOW(), INTERVAL ${RECOVERY_DAYS} DAY)`,
        [MAX_SCORE]
    );

    let recovered = 0;
    for (const row of rows) {
        try {
            const result = await applyChange(row.user_id, RECOVERY_POINTS, {
                source: 'auto_recovery',
                reason: `Không vi phạm thêm trong ${RECOVERY_DAYS} ngày`,
            });
            if (result.applied > 0) {
                recovered += 1;
                await Notification.create(
                    row.user_id,
                    'Điểm uy tín được hồi',
                    `Bạn không vi phạm thêm trong ${RECOVERY_DAYS} ngày nên được hồi ${result.applied} điểm uy tín, hiện là ${result.scoreAfter}/${MAX_SCORE}.`,
                    'alert'
                );
            }
        } catch (error) {
            console.error(`[Reputation] Recovery failed for user ${row.user_id}:`, error.message);
        }
    }
    return { checked: rows.length, recovered };
}

// Ngày dự kiến được hồi điểm tiếp theo; null nếu đang đủ điểm, còn khiếu nại chờ xử lý, hoặc chưa có mốc.
async function getNextRecovery(userId) {
    const [[row]] = await db.execute(
        `SELECT u.reputation_score, ${ANCHOR_SQL} AS anchor,
                (SELECT COUNT(*) FROM landlord_complaints c WHERE c.landlord_id = u.user_id AND c.status = 'pending') AS pending
         FROM users u WHERE u.user_id = ?`,
        [userId]
    );
    if (!row || Number(row.reputation_score) >= MAX_SCORE || !row.anchor || Number(row.pending) > 0) return null;
    const [[due]] = await db.execute('SELECT DATE_ADD(?, INTERVAL ? DAY) AS due', [row.anchor, RECOVERY_DAYS]);
    return due.due;
}

async function getHistory(userId, limit = 30) {
    const [rows] = await db.execute(
        `SELECT log_id, change_points, score_after, source, reason, created_at
         FROM reputation_logs WHERE user_id = ? ORDER BY log_id DESC LIMIT ${Number(limit) | 0}`,
        [userId]
    );
    return rows;
}

module.exports = { applyChange, runAutoRecovery, getNextRecovery, getHistory, MAX_SCORE, RECOVERY_DAYS, RECOVERY_POINTS };
