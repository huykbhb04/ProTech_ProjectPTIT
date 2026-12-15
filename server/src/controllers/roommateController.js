const db = require('../config/database');
const { validateProfile, scoreProfiles } = require('../utils/roommateMatching');
const SavedRoommate = require('../models/savedRoommateModel');
const RoommateVacancy = require('../models/roommateVacancyModel');

// What a roommate search shows about the room: the building and how many places are free.
const publicRoom = room => room && {
    building_name: room.building_name, room_number: room.room_number,
    open_slots: room.open_slots, max_occupants: room.max_occupants, occupants: room.occupants,
};

function decodeProfile(row) {
    const lifestyle = typeof row.lifestyle_vector === 'string' ? JSON.parse(row.lifestyle_vector) : row.lifestyle_vector;
    return { ...row, budget_min: Number(row.budget_min), budget_max: Number(row.budget_max), lifestyle_vector: lifestyle };
}
const CLEANLINESS_LABELS = ['Rất gọn gàng', 'Khá gọn gàng', 'Bình thường', 'Khá thoải mái'];
function buildHabitTags(v) {
    const tags = [];
    tags.push(v.smoking === 'allowed_has' ? 'Có hút thuốc' : 'Không hút thuốc');
    tags.push(v.pets === 'allowed_has' ? 'Có nuôi thú cưng' : 'Không nuôi thú cưng');
    if (Number.isInteger(v.cleanliness) && CLEANLINESS_LABELS[v.cleanliness - 1]) tags.push(CLEANLINESS_LABELS[v.cleanliness - 1]);
    return tags;
}
function computeAge(dob) {
    if (!dob) return null;
    const birth = new Date(dob);
    if (Number.isNaN(birth.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const hadBirthdayThisYear = now.getMonth() > birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() >= birth.getDate());
    if (!hadBirthdayThisYear) age--;
    return age >= 0 ? age : null;
}

module.exports = {
    getMyProfile: async (req, res) => {
        try {
            const [rows] = await db.execute('SELECT * FROM roommate_profiles WHERE user_id = ?', [req.user.user_id]);
            const vacancy = req.roommateVacancy;
            res.json({
                profile: rows[0] || null,
                role: req.roommateRole,
                // A tenant searches on behalf of a room with a free place; a guest has no room yet.
                vacancy: vacancy ? {
                    ...publicRoom(vacancy), address_full: vacancy.address_full, coordinates: vacancy.coordinates,
                    end_date: vacancy.end_date, rent_price: vacancy.base_price,
                } : null,
                eligible: req.roommateRole === 'guest' || Boolean(vacancy),
                reason: vacancy || req.roommateRole === 'guest' ? null : req.roommateVacancyReason,
            });
        } catch (error) {
            console.error('Roommate profile load failed:', error.message);
            res.status(500).json({ message: 'Không tải được hồ sơ tìm bạn.' });
        }
    },
    updateStatus: async (req, res) => {
        const status = req.body?.status;
        if (!['active', 'hidden', 'matched'].includes(status)) {
            return res.status(400).json({ message: 'Trạng thái tìm bạn không hợp lệ.' });
        }
        try {
            const [rows] = await db.execute('SELECT * FROM roommate_profiles WHERE user_id = ?', [req.user.user_id]);
            if (!rows.length) return res.status(404).json({ message: 'Bạn chưa có hồ sơ tìm bạn. Vui lòng hoàn thiện thông tin trước.' });
            if (status === 'active') {
                const validation = validateProfile(decodeProfile(rows[0]));
                if (validation) return res.status(400).json({ message: validation });
            }
            await db.execute('UPDATE roommate_profiles SET status = ? WHERE user_id = ?', [status, req.user.user_id]);
            res.json({ status, message: 'Đã cập nhật trạng thái tìm bạn.' });
        } catch (error) {
            console.error('Roommate status update failed:', error.message);
            res.status(500).json({ message: 'Không cập nhật được trạng thái tìm bạn.' });
        }
    },
    updateProfile: async (req, res) => {
        const { budget_min, budget_max, lifestyle_vector } = req.body;
        const validation = validateProfile({ budget_min, budget_max, lifestyle_vector });
        if (validation) return res.status(400).json({ message: validation });
        // Whitelist persisted fields; old vector profiles must complete the new form.
        const v = lifestyle_vector;
        const cleanVector = Object.fromEntries(['schema_version', 'gender', 'smoking', 'pets', 'cleanliness', 'shared_meals', 'sleep_start', 'sleep_end', 'wake_start', 'wake_end', 'radius_meters', 'move_in', 'lease_months'].map(key => [key, v[key]]));
        cleanVector.area = { lat: v.area.lat, lng: v.area.lng, label: v.area.label };
        try {
            const [rows] = await db.execute('SELECT profile_id, status FROM roommate_profiles WHERE user_id = ?', [req.user.user_id]);
            if (rows.length) await db.execute('UPDATE roommate_profiles SET budget_min = ?, budget_max = ?, lifestyle_vector = ? WHERE user_id = ?', [budget_min, budget_max, JSON.stringify(cleanVector), req.user.user_id]);
            else await db.execute('INSERT INTO roommate_profiles (user_id, budget_min, budget_max, lifestyle_vector) VALUES (?, ?, ?, ?)', [req.user.user_id, budget_min, budget_max, JSON.stringify(cleanVector)]);
            res.json({ message: 'Đã lưu hồ sơ tìm bạn.', status: rows.length ? rows[0].status : 'active' });
        } catch (error) {
            console.error('Roommate profile save failed:', error.message);
            res.status(500).json({ message: 'Không lưu được hồ sơ tìm bạn.' });
        }
    },
    findMatches: async (req, res) => {
        try {
            const [own] = await db.execute('SELECT * FROM roommate_profiles WHERE user_id = ?', [req.user.user_id]);
            if (!own.length) return res.status(400).json({ message: 'Vui lòng tạo hồ sơ tìm bạn trước.' });
            if (own[0].status !== 'active') return res.status(409).json({ message: 'Hồ sơ đang tạm ẩn hoặc đã tìm được bạn. Vui lòng bật tìm bạn trở lại trước khi tìm kiếm.' });
            const mine = decodeProfile(own[0]);
            const validation = validateProfile(mine);
            if (validation) return res.status(400).json({ message: validation });
            // A guest can match other guests, or a tenant who has a free place to offer.
            // A tenant already has a room, so only guests are worth showing.
            const roles = req.roommateRole === 'tenant' ? ['guest'] : ['guest', 'tenant'];
            const [others] = await db.query(
                `SELECT p.user_id, p.budget_min, p.budget_max, p.lifestyle_vector, p.updated_at, u.full_name, u.avatar_url, u.date_of_birth, u.is_verified, u.role
                 FROM roommate_profiles p JOIN users u ON p.user_id = u.user_id
                 WHERE p.user_id != ? AND p.status = 'active' AND u.role IN (?)`,
                [req.user.user_id, roles]
            );
            const offered = await RoommateVacancy.getVacancies(others.filter(row => row.role === 'tenant').map(row => row.user_id));
            const savedIds = new Set(await SavedRoommate.getSavedIds(req.user.user_id));
            const matches = [];
            for (const row of others) {
                if (row.role === 'tenant' && !offered.has(Number(row.user_id))) continue;
                let candidate;
                try { candidate = decodeProfile(row); } catch { continue; }
                const result = scoreProfiles(mine, candidate);
                if (!result) continue;
                matches.push({
                    user_id: candidate.user_id, full_name: candidate.full_name,
                    avatar_url: candidate.avatar_url, age: computeAge(row.date_of_birth),
                    is_verified: !!row.is_verified,
                    is_saved: savedIds.has(candidate.user_id),
                    room: row.role === 'tenant' ? publicRoom(offered.get(Number(row.user_id))) : null,
                    gender: candidate.lifestyle_vector?.gender || null,
                    location_label: candidate.lifestyle_vector?.area?.label || null,
                    habit_tags: buildHabitTags(candidate.lifestyle_vector),
                    sleep_start: candidate.lifestyle_vector?.sleep_start || null,
                    sleep_end: candidate.lifestyle_vector?.sleep_end || null,
                    budget_min: candidate.budget_min, budget_max: candidate.budget_max,
                    move_in: candidate.lifestyle_vector?.move_in || null,
                    lease_months: candidate.lifestyle_vector?.lease_months || null,
                    updated_at: row.updated_at,
                    match_score: result.score, match_details: result.details,
                    match_reasoning: 'Điểm tương đồng theo hồ sơ; không phải xác suất sống chung thành công.',
                });
            }
            matches.sort((a, b) => b.match_score - a.match_score || a.user_id - b.user_id);
            res.json(matches);
        } catch (error) {
            console.error('Roommate matching failed:', error.message);
            res.status(500).json({ message: 'Không thể tìm bạn lúc này. Vui lòng thử lại.' });
        }
    },
    toggleSave: async (req, res) => {
        const targetUserId = Number(req.body?.targetUserId);
        if (!Number.isInteger(targetUserId) || targetUserId === req.user.user_id) {
            return res.status(400).json({ message: 'Người dùng không hợp lệ.' });
        }
        try {
            const result = await SavedRoommate.toggle(req.user.user_id, targetUserId);
            res.json({ message: result.saved ? 'Đã lưu hồ sơ vào danh sách quan tâm' : 'Đã bỏ lưu hồ sơ', isSaved: result.saved });
        } catch (error) {
            console.error('Roommate save toggle failed:', error.message);
            res.status(500).json({ message: 'Không lưu được hồ sơ. Vui lòng thử lại.' });
        }
    },
};
