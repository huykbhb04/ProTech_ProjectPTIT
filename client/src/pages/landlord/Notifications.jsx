import React, { useState, useEffect } from 'react';
import { Bell, Check, Loader, ReceiptText, CalendarClock, AlertTriangle, Search, Users } from 'lucide-react';
import notificationService from '../../services/notificationService';
import ResidentUpdateModal from '../../components/landlord/ResidentUpdateModal';

const TopAppBar = ({ search, onSearch }) => (
    <header
        className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between px-4 md:px-6 z-30 border-b gap-6"
        style={{ backgroundColor: '#faf8ff', borderColor: '#e2e8f0' }}
    >
        <h2 className="text-[20px] font-semibold text-[#0c1a3a] whitespace-nowrap">Thông báo</h2>
        <div className="relative w-full max-w-sm">
            <Search style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 18, height: 18, color: '#737686' }} />
            <input
                type="text"
                value={search}
                onChange={(e) => onSearch(e.target.value)}
                placeholder="Tìm thông báo..."
                className="w-full pl-10 pr-4 py-2 rounded-lg border text-sm focus:outline-none focus:border-[#2563eb]"
                style={{ borderColor: '#e2e8f0', backgroundColor: 'white' }}
            />
        </div>
    </header>
);

/* ── Icon by type ── */
const NotiIcon = ({ type }) => {
    const map = {
        booking: { icon: CalendarClock, bg: '#eff4ff', color: '#2563eb' },
        bill: { icon: ReceiptText, bg: 'rgba(160, 243, 212, 0.3)', color: '#003b9e' },
        alert: { icon: AlertTriangle, bg: '#fee2e2', color: '#ba1a1a' },
        resident: { icon: Users, bg: '#eff4ff', color: '#2563eb' },
    };
    const { icon: Icon, bg, color } = map[type] || { icon: Bell, bg: '#f1f4fb', color: '#737686' };
    return (
        <div
            className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: bg }}
        >
            <Icon size={18} style={{ color }} />
        </div>
    );
};

/* ── Filter Tab ── */
const FilterTab = ({ active, label, onClick }) => (
    <button
        onClick={onClick}
        className={`px-4 py-2 rounded-full text-sm font-semibold transition-all ${
            active ? 'bg-[#2563eb] text-white' : 'text-[#434655] hover:bg-[#f1f4fb]'
        }`}
    >
        {label}
    </button>
);

const Notifications = () => {
    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('all');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [residentNotiId, setResidentNotiId] = useState(null);
    const LIMIT = 10;

    useEffect(() => { fetchNotifications(); }, []);

    const fetchNotifications = async () => {
        try {
            setLoading(true);
            const data = await notificationService.getNotifications();
            setNotifications(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const markAsRead = async (id) => {
        try {
            await notificationService.markAsRead(id);
            setNotifications(prev => prev.map(n => n.noti_id === id ? { ...n, is_read: 1 } : n));
        } catch (err) {
            console.error(err);
        }
    };

    const markAllAsRead = async () => {
        try {
            await notificationService.markAllAsRead();
            setNotifications(prev => prev.map(n => ({ ...n, is_read: 1 })));
        } catch (err) {
            console.error(err);
        }
    };

    const filtered = notifications.filter(n => {
        const matchSearch = n.title?.toLowerCase().includes(search.toLowerCase()) ||
            n.body?.toLowerCase().includes(search.toLowerCase());
        const matchFilter = filter === 'all' ? true :
            filter === 'unread' ? !n.is_read :
                n.type === filter;
        return matchSearch && matchFilter;
    });

    const totalPages = Math.ceil(filtered.length / LIMIT) || 1;
    const paginated = filtered.slice((page - 1) * LIMIT, page * LIMIT);
    const unreadCount = notifications.filter(n => !n.is_read).length;

    const FILTERS = [
        { id: 'all', label: 'Tất cả' },
        { id: 'unread', label: 'Chưa đọc' },
        { id: 'booking', label: 'Lịch hẹn' },
        { id: 'bill', label: 'Hóa đơn' },
        { id: 'resident', label: 'Khách thuê' },
        { id: 'alert', label: 'Cảnh báo' },
    ];

    const formatTime = (dateStr) => {
        const date = new Date(dateStr);
        const now = new Date();
        const diff = now - date;
        const mins = Math.floor(diff / 60000);
        const hours = Math.floor(diff / 3600000);
        const days = Math.floor(diff / 86400000);
        if (mins < 60) return `${mins} phút trước`;
        if (hours < 24) return `${hours} giờ trước`;
        if (days === 1) return 'Hôm qua';
        return `${days} ngày trước`;
    };

    return (
        <div
            className="min-h-screen pb-20 pt-20"
            style={{
                backgroundColor: '#faf8ff',
                fontFamily: "'Be Vietnam Pro', sans-serif",
                paddingLeft: '24px',
                paddingRight: '24px',
                maxWidth: '1280px',
                margin: '0 auto'
            }}
        >
            <TopAppBar search={search} onSearch={(v) => { setSearch(v); setPage(1); }} />
            {/* Header */}
            <div className="flex items-center justify-between mb-6 mt-2">
                <div className="flex items-center gap-2">
                    <h3 className="text-[20px] font-semibold text-[#0c1a3a]">Tất cả thông báo</h3>
                    {unreadCount > 0 && (
                        <span
                            className="px-3 py-1 rounded-full text-[11.5px] font-semibold text-white"
                            style={{ backgroundColor: '#2563eb' }}
                        >
                            {unreadCount} chưa đọc
                        </span>
                    )}
                </div>
                {unreadCount > 0 && (
                    <button
                        onClick={markAllAsRead}
                        className="text-[#003b9e] text-sm font-semibold hover:underline"
                    >
                        Đánh dấu tất cả là đã đọc
                    </button>
                )}
            </div>

            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center gap-2 mb-6">
                {FILTERS.map(f => (
                    <FilterTab
                        key={f.id}
                        label={f.label}
                        active={filter === f.id}
                        onClick={() => { setFilter(f.id); setPage(1); }}
                    />
                ))}
            </div>

            {/* Notifications List */}
            <div className="bg-white border rounded-xl overflow-hidden" style={{ borderColor: '#e2e8f0' }}>
                {loading ? (
                    <div className="flex justify-center py-20">
                        <Loader style={{ width: 24, height: 24, color: '#e2e8f0' }} className="animate-spin" />
                    </div>
                ) : paginated.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20">
                        <Bell style={{ width: 48, height: 48, color: '#e2e8f0' }} />
                        <p className="text-sm font-semibold text-[#737686] mt-4">Không có thông báo nào</p>
                    </div>
                ) : (
                    paginated.map(noti => (
                        <div
                            key={noti.noti_id}
                            onClick={() => {
                                if (!noti.is_read) markAsRead(noti.noti_id);
                                if (noti.type === 'resident') setResidentNotiId(noti.noti_id);
                            }}
                            className="group flex items-start gap-4 p-4 hover:bg-[#faf8ff] transition-colors border-b cursor-pointer relative"
                            style={{
                                backgroundColor: !noti.is_read ? '#f8fafc' : 'white',
                                borderColor: '#e2e8f0'
                            }}
                        >
                            <NotiIcon type={noti.type} />
                            <div className="flex-1">
                                <div className="flex items-center justify-between mb-1">
                                    <h4 className={`text-[14px] font-bold ${!noti.is_read ? 'text-[#0c1a3a]' : 'text-[#737686]'}`}>
                                        {noti.title}
                                    </h4>
                                    <span className="text-[11.5px] text-[#737686]">{formatTime(noti.created_at)}</span>
                                </div>
                                <p className={`text-[14px] ${!noti.is_read ? 'text-[#434655]' : 'text-[#737686]'}`}>
                                    {noti.body}
                                </p>
                            </div>
                            {!noti.is_read && (
                                <div className="flex flex-col items-center gap-2">
                                    <div
                                        className="w-2 h-2 rounded-full"
                                        style={{ backgroundColor: '#003b9e' }}
                                    />
                                    <button
                                        onClick={(e) => { e.stopPropagation(); markAsRead(noti.noti_id); }}
                                        className="opacity-0 group-hover:opacity-100 p-1 text-[#737686] hover:text-[#003b9e] transition-all"
                                        title="Đánh dấu đã đọc"
                                    >
                                        <Check style={{ width: 20, height: 20 }} />
                                    </button>
                                </div>
                            )}
                        </div>
                    ))
                )}

                {/* Pagination */}
                <div className="flex items-center justify-between px-6 py-4 border-t" style={{ borderColor: '#e2e8f0', backgroundColor: '#f8fafc' }}>
                    <p className="text-[14px] text-[#737686]">
                        Hiển thị {Math.min((page - 1) * LIMIT + 1, filtered.length)} - {Math.min(page * LIMIT, filtered.length)} trên {filtered.length} thông báo
                    </p>
                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={page === 1}
                            className="w-10 h-10 rounded-lg border hover:bg-[#f1f4fb] disabled:opacity-30 transition-colors flex items-center justify-center"
                            style={{ borderColor: '#e2e8f0' }}
                        >
                            <span style={{ color: '#737686' }}>‹</span>
                        </button>
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                            <button
                                key={p}
                                onClick={() => setPage(p)}
                                className="w-10 h-10 rounded-lg text-[14px] font-semibold flex items-center justify-center transition-colors"
                                style={page === p
                                    ? { backgroundColor: '#2563eb', color: 'white' }
                                    : { border: '1px solid #e2e8f0', color: '#737686' }
                                }
                            >
                                {p}
                            </button>
                        ))}
                        <button
                            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            disabled={page === totalPages}
                            className="w-10 h-10 rounded-lg border hover:bg-[#f1f4fb] disabled:opacity-30 transition-colors flex items-center justify-center"
                            style={{ borderColor: '#e2e8f0' }}
                        >
                            <span style={{ color: '#737686' }}>›</span>
                        </button>
                    </div>
                </div>
            </div>
            {residentNotiId && <ResidentUpdateModal notiId={residentNotiId} onClose={() => setResidentNotiId(null)} />}
        </div>
    );
};

export default Notifications;
