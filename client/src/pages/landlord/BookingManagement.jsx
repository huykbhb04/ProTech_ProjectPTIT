import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    Calendar, User, Search, Bell,
    Plus, ChevronLeft, ChevronRight, Building2, Loader, CalendarDays, CalendarClock, FilePen, MessageCircle
} from 'lucide-react';
import bookingService from '../../services/bookingService';
import chatService from '../../services/chatService';
import notificationService from '../../services/notificationService';
import { toast } from 'react-hot-toast';

const PAGE_SIZE = 6;

const TopAppBar = ({ unreadCount, searchTerm, onSearch }) => (
    <header
        className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between px-4 md:px-6 z-30 border-b gap-6"
        style={{ backgroundColor: '#faf8ff', borderColor: '#e2e8f0' }}
    >
        <div className="flex items-center gap-6 flex-1 min-w-0">
            <h2 className="text-[20px] font-semibold text-[#0c1a3a] whitespace-nowrap">Lịch hẹn xem phòng</h2>
            <div className="relative w-full max-w-sm hidden md:block">
                <Search style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 18, height: 18, color: '#737686' }} />
                <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => onSearch(e.target.value)}
                    placeholder="Tìm kiếm theo tên hoặc căn hộ..."
                    className="w-full pl-10 pr-4 py-2 rounded-lg border text-sm focus:outline-none focus:border-[#2563eb]"
                    style={{ borderColor: '#e2e8f0', backgroundColor: 'white' }}
                />
            </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
            <Link to="/landlord/properties" className="text-white px-4 py-1.5 rounded-lg text-sm font-semibold hover:opacity-90 transition-all" style={{ backgroundColor: '#2563eb' }}>
                + Thêm tòa nhà
            </Link>
            <div className="h-6 w-px" style={{ backgroundColor: '#e2e8f0' }} />
            <Link to="/landlord/notifications" className="p-1.5 rounded-full hover:bg-[#f1f4fb] transition-all relative">
                <Bell style={{ color: '#434655', width: 20, height: 20 }} />
                {unreadCount > 0 && <span className="absolute top-1 right-1 w-2 h-2 rounded-full border-2" style={{ backgroundColor: '#ba1a1a', borderColor: '#faf8ff' }} />}
            </Link>
        </div>
    </header>
);

const StatCard = ({ label, value, color, trend }) => (
    <div className="bg-white rounded-xl border p-4" style={{ borderColor: '#e2e8f0' }}>
        <p className="text-[11.5px] text-[#737686] uppercase tracking-wider mb-1">{label}</p>
        <div className="flex items-end gap-2">
            <span className="text-[32px] font-bold" style={{ color }}>{value}</span>
            {trend && <span className="text-[11.5px] pb-2" style={{ color: '#2563eb' }}>{trend}</span>}
        </div>
    </div>
);

const StatusBadge = ({ status }) => {
    const statusMap = {
        pending: { label: 'Đang chờ', bg: '#fef3c7', color: '#d97706' },
        confirmed: { label: 'Đã xác nhận', bg: '#eff4ff', color: '#003b9e' },
        rejected: { label: 'Đã từ chối', bg: '#fee2e2', color: '#dc2626' },
        completed: { label: 'Đã hoàn thành', bg: '#e2e8f0', color: '#737686' }
    };
    const s = statusMap[status] || { label: status, bg: '#e2e8f0', color: '#737686' };
    return <span className="px-3 py-1 rounded-full text-[11.5px] font-bold uppercase" style={{ backgroundColor: s.bg, color: s.color }}>{s.label}</span>;
};

const LogPreview = ({ log }) => {
    if (!log) return <span className="text-[#737686]">Không có log</span>;
    if (typeof log === 'object') {
        return (
            <div className="space-y-1 text-[13px] text-[#434655]">
                <div>Hành động: <strong>{log.action}</strong></div>
                <div>Thời gian: <strong>{log.confirmedAt || log.rejectedAt}</strong></div>
                <div>Lý do / ghi chú: <strong>{log.landlordNotes || log.reason || '—'}</strong></div>
                <div>Trạng thái trước: <strong>{log.previousStatus || '—'}</strong></div>
            </div>
        );
    }
    return <pre className="whitespace-pre-wrap rounded-lg bg-[#faf8ff] p-3 text-[12px] text-[#434655]">{String(log)}</pre>;
};

const formatBookingDate = (booking) => {
    const raw = booking.booking_date || booking.scheduled_date;
    if (!raw) return 'Chưa xác định';
    return new Date(raw).toLocaleDateString('vi-VN');
};

const formatBookingTime = (booking) => booking.booking_time || booking.scheduled_time || 'N/A';

const BookingCard = ({ booking, onConfirm, onReject, onViewLog, onComplete, onMessage, onViewContract }) => {
    const isPending = booking.status === 'pending';

    return (
        <div className="bg-white p-6 rounded-[12px] border flex items-center justify-between hover:bg-[#faf8ff] transition-all" style={{ borderColor: '#e2e8f0' }}>
            <div className="flex items-center gap-6 w-1/4">
                <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ backgroundColor: '#e0e7ff' }}>
                    <User style={{ width: 24, height: 24, color: '#4338ca' }} />
                </div>
                <div>
                    <h4 className="font-bold text-[16px] text-[#0c1a3a]">{booking.tenant_name}</h4>
                    <p className="text-[14px] text-[#434655]">{booking.tenant_phone || 'Chưa có'}</p>
                </div>
            </div>
            <div className="flex flex-col gap-1 w-1/4">
                <div className="flex items-center gap-2 text-[14px]">
                    <Building2 style={{ width: 20, height: 20, color: '#004ac6' }} />
                    <span className="font-semibold">{booking.building_name} - Phòng {booking.room_number}</span>
                </div>
                <div className="flex items-center gap-4 text-[#737686] text-[14px]">
                    <span className="flex items-center gap-1"><CalendarDays style={{ width: 16, height: 16 }} />{formatBookingDate(booking)}</span>
                    <span className="flex items-center gap-1"><CalendarClock style={{ width: 16, height: 16 }} />{formatBookingTime(booking)}</span>
                </div>
            </div>
            <div className="flex items-center justify-center w-1/4">
                <div className="flex flex-col items-center gap-2">
                    <StatusBadge status={booking.status} />
                    <button onClick={() => onViewLog(booking)} className="text-[12px] text-[#004ac6] font-semibold underline">Xem log</button>
                </div>
            </div>
            <div className="flex items-center gap-2 w-1/4 justify-end">
                <button onClick={() => onMessage(booking)} title="Nhắn tin với người thuê" className="w-9 h-9 flex items-center justify-center rounded-lg border hover:bg-[#f1f4fb] transition-colors" style={{ borderColor: '#e2e8f0', color: '#004ac6' }}><MessageCircle style={{ width: 16, height: 16 }} /></button>
                {isPending ? (
                    <>
                        <button onClick={() => onConfirm(booking)} className="px-4 py-2 rounded-lg text-[14px] font-semibold text-white hover:opacity-90 transition-all" style={{ backgroundColor: '#2563eb' }}>Xác nhận</button>
                        <button onClick={() => onReject(booking.booking_id)} className="px-4 py-2 rounded-lg text-[14px] font-semibold border hover:bg-[#fee2e2] transition-all" style={{ borderColor: '#dc2626', color: '#dc2626' }}>Từ chối</button>
                    </>
                ) : booking.status === 'confirmed' ? (
                    <button onClick={() => onComplete(booking.booking_id)} className="px-4 py-2 rounded-lg text-[14px] font-semibold text-white hover:opacity-90" style={{ backgroundColor: '#2563eb' }}>Đã xem phòng</button>
                ) : booking.status === 'completed' ? (
                    booking.contract_id ? (
                        <button onClick={() => onViewContract(booking.contract_id)} className="flex items-center gap-1 px-4 py-2 rounded-lg text-[14px] font-semibold border hover:border-[#004ac6] hover:text-[#004ac6] transition-all" style={{ borderColor: '#e2e8f0', color: '#434655' }}>
                            <FilePen style={{ width: 16, height: 16 }} />
                            {booking.contract_status === 'draft' ? 'Chỉnh sửa điều khoản' : 'Xem hợp đồng'}
                        </button>
                    ) : (
                        <span className="flex items-center gap-1 px-4 py-2 rounded-lg text-[14px] font-semibold" style={{ color: '#737686' }}><FilePen style={{ width: 16, height: 16 }} />Chờ người thuê ký hợp đồng</span>
                    )
                ) : (
                    <button className="px-4 py-2 rounded-lg text-[14px] font-semibold border hover:border-[#004ac6] hover:text-[#004ac6] transition-all" style={{ borderColor: '#e2e8f0', color: '#434655' }}>Chi tiết</button>
                )}
            </div>
        </div>
    );
};

const ConfirmModal = ({ booking, onClose, onConfirm, loading }) => {
    const [form, setForm] = useState({ leadName: '', leadPhone: '', notes: '' });
    if (!booking) return null;
    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={onClose} />
            <div className="relative bg-white rounded-[16px] w-full max-w-md shadow-xl" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
                <div className="p-6 border-b" style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }}><h3 className="text-[20px] font-bold text-[#0c1a3a]">Xác nhận lịch hẹn</h3></div>
                <div className="p-6 space-y-4">
                    <div className="p-4 rounded-xl" style={{ backgroundColor: '#eff4ff' }}><p className="text-[14px] text-[#0c1a3a]">Hệ thống sẽ tự động gửi thông báo xác nhận cho khách hàng <strong>{booking.tenant_name}</strong>.</p></div>
                    <div className="space-y-3">
                        <input value={form.leadName} onChange={(e) => setForm({ ...form, leadName: e.target.value })} className="w-full rounded-lg border px-3 py-2" placeholder="Người dẫn xem" />
                        <input value={form.leadPhone} onChange={(e) => setForm({ ...form, leadPhone: e.target.value })} className="w-full rounded-lg border px-3 py-2" placeholder="Số điện thoại" />
                        <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full rounded-lg border px-3 py-2" placeholder="Ghi chú" rows={3} />
                    </div>
                    <button onClick={() => onConfirm(form)} disabled={loading} className="w-full py-3 rounded-lg text-white font-semibold text-[14px] hover:opacity-90 transition-all disabled:opacity-50" style={{ backgroundColor: '#2563eb' }}>{loading ? 'Đang xử lý...' : 'Xác nhận ngay'}</button>
                </div>
            </div>
        </div>
    );
};

const LogModal = ({ booking, onClose }) => {
    if (!booking) return null;
    const log = booking.confirm_log ? (() => { try { return JSON.parse(booking.confirm_log); } catch { return booking.confirm_log; } })() : null;
    return (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={onClose} />
            <div className="relative bg-white rounded-[16px] w-full max-w-lg shadow-xl">
                <div className="p-6 border-b" style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }}><h3 className="text-[20px] font-bold text-[#0c1a3a]">Confirm log</h3></div>
                <div className="p-6"><LogPreview log={log} /></div>
                <div className="p-6 border-t" style={{ borderColor: '#e2e8f0' }}><button onClick={onClose} className="w-full py-2 rounded-lg border">Đóng</button></div>
            </div>
        </div>
    );
};

const BookingManagement = () => {
    const navigate = useNavigate();
    const [bookings, setBookings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [buildingFilter, setBuildingFilter] = useState('all');
    const [confirmModal, setConfirmModal] = useState(null);
    const [logModal, setLogModal] = useState(null);
    const [confirming, setConfirming] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const [page, setPage] = useState(1);

    useEffect(() => {
        fetchBookings();
        notificationService.getNotifications()
            .then((list) => setUnreadCount((list || []).filter((n) => !n.is_read).length))
            .catch(() => {});
    }, []);

    const fetchBookings = async () => {
        try {
            setLoading(true);
            const data = await bookingService.getLandlordBookings();
            setBookings(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error fetching bookings:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleConfirm = async (formData) => {
        setConfirming(true);
        try {
            await bookingService.confirmBooking(confirmModal.booking_id, {
                leadPersonName: formData.leadName,
                leadPersonPhone: formData.leadPhone,
                landlordNotes: formData.notes,
            });
            setConfirmModal(null);
            fetchBookings();
            alert('Đã xác nhận lịch xem phòng thành công!');
        } catch (error) {
            alert('Lỗi: ' + (error.response?.data?.message || error.message));
        } finally {
            setConfirming(false);
        }
    };

    const handleReject = async (id) => {
        const reason = window.prompt('Nhập lý do từ chối (không bắt buộc):', '');
        if (window.confirm('Bạn có chắc muốn từ chối lịch hẹn này?')) {
            try {
                await bookingService.rejectBooking(id, { reason });
                fetchBookings();
            } catch (error) {
                alert('Lỗi: ' + error.message);
            }
        }
    };

    const handleComplete = async (id) => {
        try {
            await bookingService.completeBooking(id);
            toast.success('Đã đánh dấu hoàn thành lịch xem phòng');
            await fetchBookings();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể hoàn thành lịch hẹn');
        }
    };

    const handleViewContract = (contractId) => navigate(`/landlord/contracts/${contractId}`);

    const handleMessage = async (booking) => {
        try {
            const { conversationId } = await chatService.createDirectWithTenant(booking.tenant_id, booking.room_id);
            navigate('/landlord/messages', { state: { conversationId } });
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể bắt đầu cuộc trò chuyện.');
        }
    };

    const buildingOptions = useMemo(
        () => Array.from(new Set(bookings.map((b) => b.building_name).filter(Boolean))),
        [bookings]
    );

    const filtered = bookings.filter(b => {
        const matchesSearch = b.tenant_name?.toLowerCase().includes(searchTerm.toLowerCase()) || b.building_name?.toLowerCase().includes(searchTerm.toLowerCase()) || b.room_number?.toString().includes(searchTerm);
        const matchesStatus = statusFilter === 'all' || b.status === statusFilter;
        const matchesBuilding = buildingFilter === 'all' || b.building_name === buildingFilter;
        return matchesSearch && matchesStatus && matchesBuilding;
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    useEffect(() => { setPage(1); }, [searchTerm, statusFilter, buildingFilter]);

    const stats = { total: bookings.length, pending: bookings.filter(b => b.status === 'pending').length, confirmed: bookings.filter(b => b.status === 'confirmed').length };

    return (
        <div className="min-h-screen pb-20 pt-20" style={{ backgroundColor: '#faf8ff', fontFamily: "'Be Vietnam Pro', sans-serif", paddingLeft: '24px', paddingRight: '24px', maxWidth: '1280px', margin: '0 auto' }}>
            <TopAppBar unreadCount={unreadCount} searchTerm={searchTerm} onSearch={setSearchTerm} />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6 mt-6">
                <StatCard label="Tổng số lịch hẹn" value={stats.total} color="#0c1a3a" />
                <StatCard label="Đang chờ duyệt" value={stats.pending} color="#b45309" trend={stats.pending ? 'Cần xử lý' : 'Đã xử lý hết'} />
                <StatCard label="Đã xác nhận" value={stats.confirmed} color="#2563eb" />
            </div>
            <div className="p-4 rounded-xl flex flex-wrap items-center gap-3 mb-6" style={{ backgroundColor: '#f3f5fc', border: '1px solid #e2e8f0' }}>
                <div className="relative flex-grow max-w-md"><Search style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 20, height: 20, color: '#737686' }} /><input type="text" placeholder="Tìm kiếm khách hàng..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full pl-10 pr-4 py-2 rounded-lg border text-[14px] focus:outline-none focus:border-[#2563eb]" style={{ borderColor: '#e2e8f0', backgroundColor: 'white' }} /></div>
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-4 py-2 rounded-lg border text-[14px] focus:outline-none focus:border-[#2563eb]" style={{ borderColor: '#e2e8f0', backgroundColor: 'white' }}><option value="all">Tất cả trạng thái</option><option value="pending">Đang chờ</option><option value="confirmed">Đã xác nhận</option><option value="rejected">Từ chối</option><option value="completed">Đã hoàn thành</option></select>
                <select value={buildingFilter} onChange={e => setBuildingFilter(e.target.value)} className="px-4 py-2 rounded-lg border text-[14px] focus:outline-none focus:border-[#2563eb]" style={{ borderColor: '#e2e8f0', backgroundColor: 'white' }}>
                    <option value="all">Mọi tòa nhà</option>
                    {buildingOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
            </div>
            <div className="flex flex-col gap-4 mb-6">
                {loading ? <div className="flex justify-center py-20"><Loader style={{ width: 24, height: 24, color: '#e2e8f0' }} className="animate-spin" /></div> : filtered.length === 0 ? <div className="bg-white rounded-xl border p-16 text-center" style={{ borderColor: '#e2e8f0' }}><Calendar style={{ width: 48, height: 48, color: '#e2e8f0', margin: '0 auto' }} /><p className="text-[14px] font-semibold text-[#737686] mt-4">Không có lịch hẹn nào</p></div> : paged.map(booking => <BookingCard key={booking.booking_id} booking={booking} onConfirm={setConfirmModal} onReject={handleReject} onViewLog={setLogModal} onComplete={handleComplete} onMessage={handleMessage} onViewContract={handleViewContract} />)}
            </div>
            {!loading && filtered.length > 0 && (
                <div className="flex items-center justify-between border-t pt-6" style={{ borderColor: '#e2e8f0' }}>
                    <span className="text-[14px] text-[#737686]">Hiển thị {paged.length}/{filtered.length} kết quả</span>
                    <div className="flex items-center gap-1">
                        <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="w-10 h-10 rounded-lg border flex items-center justify-center hover:bg-[#f1f4fb] transition-colors disabled:opacity-40" style={{ borderColor: '#e2e8f0' }}><ChevronLeft style={{ width: 16, height: 16, color: '#737686' }} /></button>
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                            <button key={p} onClick={() => setPage(p)} className="w-10 h-10 rounded-lg text-[14px] font-bold flex items-center justify-center transition-colors" style={p === currentPage ? { backgroundColor: '#2563eb', color: 'white' } : { border: '1px solid #e2e8f0', color: '#434655' }}>{p}</button>
                        ))}
                        <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="w-10 h-10 rounded-lg border flex items-center justify-center hover:bg-[#f1f4fb] transition-colors disabled:opacity-40" style={{ borderColor: '#e2e8f0' }}><ChevronRight style={{ width: 16, height: 16, color: '#737686' }} /></button>
                    </div>
                </div>
            )}
            <ConfirmModal booking={confirmModal} onClose={() => setConfirmModal(null)} onConfirm={handleConfirm} loading={confirming} />
            <LogModal booking={logModal} onClose={() => setLogModal(null)} />
        </div>
    );
};

export default BookingManagement;
