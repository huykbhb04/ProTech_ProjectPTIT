const db = require('../config/database');
const Notification = require('../models/notificationModel');
const reputation = require('../services/reputationService');

const MAX_ADJUST = 50;

const loadLandlord = async (id) => {
    const [[user]] = await db.execute("SELECT user_id, full_name, role, reputation_score FROM users WHERE user_id = ?", [id]);
    return user && user.role === 'landlord' ? user : null;
};

// ----- Chủ trọ xem điểm của chính mình -----
exports.myReputation = async (req, res) => {
    try {
        const userId = req.user.user_id || req.user.userId;
        const [[user]] = await db.execute('SELECT reputation_score FROM users WHERE user_id = ?', [userId]);
        res.json({
            score: Number(user?.reputation_score ?? reputation.MAX_SCORE),
            next_recovery_at: await reputation.getNextRecovery(userId),
            recovery_days: reputation.RECOVERY_DAYS,
            recovery_points: reputation.RECOVERY_POINTS,
            history: await reputation.getHistory(userId),
        });
    } catch (error) {
        console.error('myReputation error:', error);
        res.status(500).json({ message: 'Không tải được lịch sử điểm uy tín.' });
    }
};

// ----- Admin -----
exports.adminGet = async (req, res) => {
    try {
        const landlord = await loadLandlord(req.params.id);
        if (!landlord) return res.status(404).json({ message: 'Không tìm thấy chủ trọ.' });
        res.json({
            score: Number(landlord.reputation_score),
            full_name: landlord.full_name,
            next_recovery_at: await reputation.getNextRecovery(landlord.user_id),
            history: await reputation.getHistory(landlord.user_id, 50),
        });
    } catch (error) {
        console.error('adminGet reputation error:', error);
        res.status(500).json({ message: 'Không tải được điểm uy tín.' });
    }
};

// Admin chỉnh điểm tay (cộng để khôi phục, trừ để xử phạt) và bắt buộc ghi lý do.
exports.adminAdjust = async (req, res) => {
    try {
        const landlord = await loadLandlord(req.params.id);
        if (!landlord) return res.status(404).json({ message: 'Không tìm thấy chủ trọ.' });

        const change = Number(req.body.change);
        if (!Number.isInteger(change) || change === 0 || Math.abs(change) > MAX_ADJUST) {
            return res.status(400).json({ message: `Số điểm phải là số nguyên khác 0, tối đa ${MAX_ADJUST} mỗi lần.` });
        }
        const reason = String(req.body.reason || '').trim();
        if (reason.length < 3) return res.status(400).json({ message: 'Vui lòng ghi lý do điều chỉnh.' });

        const adminId = req.user.user_id || req.user.userId;
        const result = await reputation.applyChange(landlord.user_id, change, { source: 'admin_adjust', reason, adminId });
        if (result.applied === 0) {
            return res.status(400).json({ message: change > 0 ? 'Điểm đã ở mức tối đa.' : 'Điểm đã bằng 0.' });
        }

        await Notification.create(
            landlord.user_id,
            result.applied > 0 ? 'Điểm uy tín được cộng' : 'Điểm uy tín bị trừ',
            `Quản trị viên ${result.applied > 0 ? 'cộng' : 'trừ'} ${Math.abs(result.applied)} điểm uy tín của bạn. Lý do: ${reason}. Điểm hiện tại: ${result.scoreAfter}/${reputation.MAX_SCORE}.`,
            'alert'
        ).catch((err) => console.error('Notify landlord failed:', err.message));

        res.json({ message: 'Đã điều chỉnh điểm uy tín.', ...result });
    } catch (error) {
        console.error('adminAdjust reputation error:', error);
        res.status(500).json({ message: 'Không điều chỉnh được điểm uy tín.' });
    }
};
