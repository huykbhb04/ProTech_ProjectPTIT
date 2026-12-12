const db = require('../config/database');

// Roommate matching is for guests still searching for a room (to split one
// together before signing). Read the current database role so an old token
// cannot retain or lose roommate access after a role change.
module.exports = async function roommateTenantOnly(req, res, next) {
    if (!req.user?.user_id) return res.status(401).json({ message: 'Vui lòng đăng nhập.' });
    try {
        const [users] = await db.execute('SELECT role FROM users WHERE user_id = ?', [req.user.user_id]);
        if (!users.length || users[0].role !== 'guest') {
            return res.status(403).json({ message: 'Chức năng tìm bạn cùng phòng chỉ dành cho khách đang tìm phòng (chưa ký hợp đồng).' });
        }
        return next();
    } catch (error) {
        console.error('Roommate role check failed:', error.message);
        return res.status(500).json({ message: 'Không kiểm tra được quyền tìm bạn. Vui lòng thử lại.' });
    }
};
