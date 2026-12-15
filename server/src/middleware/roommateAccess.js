const db = require('../config/database');
const RoommateVacancy = require('../models/roommateVacancyModel');

// Roommate matching is open to two kinds of renter:
//  - a guest still searching, who wants to share a new room, and
//  - a tenant whose room still has a free place (max_occupants minus the people in
//    the contract), who wants one more roommate.
// The role is read from the database so an old token cannot keep or lose access
// after a guest signs a contract. With `allowFullRoom` a tenant whose room is full
// still gets through, with `req.roommateVacancy = null`, so the page can say why.
module.exports = function roommateAccess({ allowFullRoom = false } = {}) {
    return async function roommateAccessCheck(req, res, next) {
        if (!req.user?.user_id) return res.status(401).json({ message: 'Vui lòng đăng nhập.' });
        try {
            const [users] = await db.execute('SELECT role FROM users WHERE user_id = ?', [req.user.user_id]);
            const role = users[0]?.role;
            if (role === 'guest') {
                req.roommateRole = 'guest';
                req.roommateVacancy = null;
                return next();
            }
            if (role === 'tenant') {
                const { vacancy, reason } = await RoommateVacancy.getVacancy(req.user.user_id);
                if (!vacancy && !allowFullRoom) return res.status(403).json({ message: reason, code: 'no_vacancy' });
                req.roommateRole = 'tenant';
                req.roommateVacancy = vacancy;
                req.roommateVacancyReason = reason;
                return next();
            }
            return res.status(403).json({ message: 'Chức năng tìm bạn cùng phòng chỉ dành cho khách đang tìm phòng hoặc người thuê còn chỗ trống trong phòng.' });
        } catch (error) {
            console.error('Roommate role check failed:', error.message);
            return res.status(500).json({ message: 'Không kiểm tra được quyền tìm bạn. Vui lòng thử lại.' });
        }
    };
};
