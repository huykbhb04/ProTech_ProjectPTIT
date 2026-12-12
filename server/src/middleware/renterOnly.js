const db = require('../config/database');

// Tenant (active contract) and guest (still searching) are the two "renter"
// roles that share chat features (AI assistant, contacting a landlord) — as
// opposed to roommate matching, which is guest-only (see roommateTenantOnly).
// Read the current database role so an old token can't retain or lose access
// after a role change (e.g. a guest who just signed a contract).
module.exports = async function renterOnly(req, res, next) {
    if (!req.user?.user_id) return res.status(401).json({ message: 'Vui lòng đăng nhập.' });
    try {
        const [users] = await db.execute('SELECT role FROM users WHERE user_id = ?', [req.user.user_id]);
        if (!users.length || !['tenant', 'guest'].includes(users[0].role)) {
            return res.status(403).json({ message: 'Chỉ người thuê hoặc khách đang tìm phòng mới có thể dùng chức năng này.' });
        }
        return next();
    } catch (error) {
        console.error('Renter role check failed:', error.message);
        return res.status(500).json({ message: 'Không kiểm tra được quyền truy cập. Vui lòng thử lại.' });
    }
};
