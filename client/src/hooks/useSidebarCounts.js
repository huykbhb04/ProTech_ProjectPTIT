import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import api from '../services/api';
import { isFirebaseConfigured } from '../services/firebase';
import { ensureFirebaseAuth, subscribeSidebarSignal } from '../services/firebaseClientService';

export const SIDEBAR_COUNTS_EVENT = 'sidebar-counts:refresh';
// Firebase đẩy tín hiệu realtime; hỏi lại định kỳ làm dự phòng (mất kết nối, hoặc Firestore chưa cho phép đọc).
const POLL_MS = 30000;

// Số việc cần xử lý theo vai trò (thông báo chưa đọc, lịch xem chờ xác nhận, hợp đồng chờ ký...).
// Cập nhật realtime qua Firebase (server ghi tín hiệu vào notification_meta), ngoài ra tự làm mới khi đổi trang, khi quay lại tab, định kỳ và sau mỗi thao tác thay đổi dữ liệu
// (api.js phát sự kiện SIDEBAR_COUNTS_EVENT).
const useSidebarCounts = () => {
    const { pathname } = useLocation();
    const authUser = useSelector((state) => state.auth?.user);
    const userId = authUser?.user_id || authUser?.id || null;
    const [counts, setCounts] = useState({});

    const load = useCallback(() => {
        api.get('/sidebar-counts').then((res) => setCounts(res.data || {})).catch(() => {});
    }, []);

    useEffect(() => { load(); }, [load, pathname]);

    useEffect(() => {
        let timer = null;
        const refreshSoon = () => {
            clearTimeout(timer);
            timer = setTimeout(load, 400);
        };
        const interval = setInterval(load, POLL_MS);
        window.addEventListener('focus', refreshSoon);
        window.addEventListener(SIDEBAR_COUNTS_EVENT, refreshSoon);
        return () => {
            clearTimeout(timer);
            clearInterval(interval);
            window.removeEventListener('focus', refreshSoon);
            window.removeEventListener(SIDEBAR_COUNTS_EVENT, refreshSoon);
        };
    }, [load]);

    useEffect(() => {
        if (!isFirebaseConfigured || !userId) return undefined;
        let active = true;
        let unsubscribe = null;
        let timer = null;
        ensureFirebaseAuth(userId).then((authed) => {
            if (!active || !authed) return;
            unsubscribe = subscribeSidebarSignal(userId, () => {
                clearTimeout(timer);
                timer = setTimeout(load, 300);
            });
        });
        return () => {
            active = false;
            clearTimeout(timer);
            if (unsubscribe) unsubscribe();
        };
    }, [userId, load]);

    return counts;
};

export default useSidebarCounts;
