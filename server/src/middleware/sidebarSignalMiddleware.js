const db = require('../config/database');
const firebaseService = require('../services/firebaseService');

// Việc nào làm tăng số cần xử lý của admin mà không tạo thông báo cho họ.
const ADMIN_WORK_PATHS = [
    /^\/api\/reports(\/|$)/,
    /^\/api\/tenant\/complaints$/,
    /^\/api\/landlord\/banners(\/|$)/,
    /^\/api\/users\/verify-id$/,
];

let cachedAdminIds = null;
let cachedAt = 0;

async function getAdminIds() {
    if (cachedAdminIds && Date.now() - cachedAt < 5 * 60 * 1000) return cachedAdminIds;
    const [rows] = await db.execute("SELECT user_id FROM users WHERE role = 'admin'");
    cachedAdminIds = rows.map((row) => row.user_id);
    cachedAt = Date.now();
    return cachedAdminIds;
}

// Sau mỗi thao tác ghi thành công vào những mục trên, đẩy tín hiệu realtime cho mọi admin.
const signalAdminsOnWrite = (req, res, next) => {
    if (req.method !== 'GET' && ADMIN_WORK_PATHS.some((pattern) => pattern.test(req.originalUrl.split('?')[0]))) {
        res.on('finish', () => {
            if (res.statusCode >= 400) return;
            getAdminIds()
                .then((ids) => firebaseService.signalSidebarCounts(ids))
                .catch((err) => console.error('[SidebarSignal] failed:', err.message));
        });
    }
    next();
};

module.exports = { signalAdminsOnWrite };
