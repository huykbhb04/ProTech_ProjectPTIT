import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wrench, Loader, Bell, Building2, User, TriangleAlert } from 'lucide-react';
import maintenanceService from '../../services/maintenanceService';
import notificationService from '../../services/notificationService';
import { toast } from 'react-hot-toast';

const TopAppBar = ({ unreadCount }) => (
    <header
        className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between px-4 md:px-6 z-30 border-b"
        style={{ backgroundColor: '#faf8ff', borderColor: '#e2e8f0' }}
    >
        <h2 className="text-[20px] font-semibold text-[#0c1a3a]">Bảo trì</h2>
        <Link to="/landlord/notifications" className="p-1.5 rounded-full hover:bg-[#f1f4fb] transition-all relative">
            <Bell style={{ color: '#434655', width: 20, height: 20 }} />
            {unreadCount > 0 && <span className="absolute top-1 right-1 w-2 h-2 rounded-full border-2" style={{ backgroundColor: '#ba1a1a', borderColor: '#faf8ff' }} />}
        </Link>
    </header>
);

const StatCard = ({ icon, iconBg, label, value }) => (
    <div className="rounded-[14px] p-4 flex flex-col justify-between border" style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}>
        <div className="flex justify-between items-start">
            <span className="text-sm font-semibold text-[#434655]">{label}</span>
            <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: iconBg }}>{icon}</div>
        </div>
        <p className="mt-2 text-[24px] font-semibold text-[#0c1a3a] leading-7">{value}</p>
    </div>
);

const SEVERITY_META = {
    low: { label: 'Thấp', bg: '#e2e8f0', color: '#737686' },
    medium: { label: 'Trung bình', bg: '#fef3c7', color: '#b45309' },
    high: { label: 'Cao', bg: '#ffedd5', color: '#c2410c' },
    emergency: { label: 'Khẩn cấp', bg: '#fee2e2', color: '#dc2626' },
};

const STATUS_META = {
    open: { label: 'Chờ xử lý', bg: '#fef3c7', color: '#b45309' },
    in_progress: { label: 'Đang sửa chữa', bg: '#eff4ff', color: '#2563eb' },
    resolved: { label: 'Đã hoàn thành', bg: '#dcfce7', color: '#16a34a' },
};

const SeverityBadge = ({ severity }) => {
    const s = SEVERITY_META[severity] || SEVERITY_META.medium;
    return <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold" style={{ backgroundColor: s.bg, color: s.color }}>{s.label}</span>;
};

const StatusBadge = ({ status }) => {
    const s = STATUS_META[status] || STATUS_META.open;
    return <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold" style={{ backgroundColor: s.bg, color: s.color }}>{s.label}</span>;
};

const FilterTab = ({ active, label, onClick }) => (
    <button
        onClick={onClick}
        className={`px-4 py-2 rounded-full text-sm font-semibold transition-all ${active ? 'bg-[#2563eb] text-white' : 'text-[#434655] hover:bg-[#f1f4fb]'}`}
    >
        {label}
    </button>
);

const Maintenance = () => {
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('all');
    const [unreadCount, setUnreadCount] = useState(0);
    const [updatingId, setUpdatingId] = useState(null);

    const fetchRequests = async () => {
        try {
            setLoading(true);
            const data = await maintenanceService.getLandlordRequests();
            setRequests(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error(err);
            toast.error('Không thể tải danh sách yêu cầu bảo trì.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchRequests();
        notificationService.getNotifications()
            .then((list) => setUnreadCount((list || []).filter((n) => !n.is_read).length))
            .catch(() => {});
    }, []);

    const handleStatusChange = async (requestId, status) => {
        setUpdatingId(requestId);
        try {
            await maintenanceService.updateStatus(requestId, status);
            setRequests((prev) => prev.map((r) => r.request_id === requestId ? { ...r, status } : r));
            toast.success('Đã cập nhật trạng thái yêu cầu bảo trì.');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không thể cập nhật trạng thái.');
        } finally {
            setUpdatingId(null);
        }
    };

    const filtered = requests.filter((r) => filter === 'all' || r.status === filter);

    const stats = {
        total: requests.length,
        open: requests.filter((r) => r.status === 'open').length,
        inProgress: requests.filter((r) => r.status === 'in_progress').length,
        resolved: requests.filter((r) => r.status === 'resolved').length,
    };

    return (
        <div
            className="min-h-screen pb-20 pt-20"
            style={{ backgroundColor: '#faf8ff', fontFamily: "'Be Vietnam Pro', sans-serif", paddingLeft: '24px', paddingRight: '24px', maxWidth: '1280px', margin: '0 auto' }}
        >
            <TopAppBar unreadCount={unreadCount} />
            <div className="flex items-end justify-between mb-6 mt-2">
                <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#737686] mb-1">Vận hành</p>
                    <h1 className="text-[24px] font-semibold text-[#0c1a3a] leading-8">Yêu cầu bảo trì</h1>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                <StatCard icon={<Wrench style={{ color: '#2563eb', width: 18, height: 18 }} />} iconBg="#eff4ff" label="Tổng yêu cầu" value={stats.total} />
                <StatCard icon={<TriangleAlert style={{ color: '#b45309', width: 18, height: 18 }} />} iconBg="#fef3c7" label="Chờ xử lý" value={stats.open} />
                <StatCard icon={<Wrench style={{ color: '#2563eb', width: 18, height: 18 }} />} iconBg="#eff4ff" label="Đang sửa chữa" value={stats.inProgress} />
                <StatCard icon={<Wrench style={{ color: '#16a34a', width: 18, height: 18 }} />} iconBg="#dcfce7" label="Đã hoàn thành" value={stats.resolved} />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-full mb-6 w-fit" style={{ backgroundColor: '#f1f4fb' }}>
                <FilterTab label="Tất cả" active={filter === 'all'} onClick={() => setFilter('all')} />
                <FilterTab label="Chờ xử lý" active={filter === 'open'} onClick={() => setFilter('open')} />
                <FilterTab label="Đang sửa chữa" active={filter === 'in_progress'} onClick={() => setFilter('in_progress')} />
                <FilterTab label="Đã hoàn thành" active={filter === 'resolved'} onClick={() => setFilter('resolved')} />
            </div>

            {loading ? (
                <div className="flex justify-center py-20 rounded-[14px] border" style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}>
                    <Loader style={{ width: 24, height: 24, color: '#e2e8f0' }} className="animate-spin" />
                </div>
            ) : filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 rounded-[14px] border" style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}>
                    <Wrench style={{ width: 48, height: 48, color: '#e2e8f0' }} />
                    <p className="text-sm font-semibold text-[#737686] mt-4">Không có yêu cầu bảo trì nào</p>
                </div>
            ) : (
                <>
                    {/* Mobile: stacked cards */}
                    <div className="space-y-3 md:hidden">
                        {filtered.map((item) => (
                            <div key={item.request_id} className="rounded-[14px] border p-4" style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}>
                                <div className="flex items-start justify-between gap-3 mb-3">
                                    <p className="text-sm font-semibold text-[#0c1a3a] line-clamp-2">{item.issue_description}</p>
                                    <SeverityBadge severity={item.ai_severity} />
                                </div>
                                <div className="space-y-1.5 mb-3">
                                    <div className="flex items-center gap-1.5 text-sm text-[#0c1a3a]">
                                        <Building2 style={{ width: 14, height: 14, color: '#737686' }} />
                                        {item.building_name} · Phòng {item.room_number}
                                    </div>
                                    <div className="flex items-center gap-1.5 text-sm text-[#434655]">
                                        <User style={{ width: 14, height: 14, color: '#737686' }} />
                                        {item.tenant_name}
                                    </div>
                                </div>
                                <div className="flex items-center justify-between gap-3 pt-3 border-t" style={{ borderColor: '#e2e8f0' }}>
                                    <StatusBadge status={item.status} />
                                    <select
                                        value={item.status}
                                        disabled={updatingId === item.request_id}
                                        onChange={(e) => handleStatusChange(item.request_id, e.target.value)}
                                        className="px-3 py-1.5 rounded-lg border text-[13px] font-semibold focus:outline-none focus:border-[#2563eb] disabled:opacity-50"
                                        style={{ borderColor: '#e2e8f0' }}
                                    >
                                        <option value="open">Chờ xử lý</option>
                                        <option value="in_progress">Đang sửa chữa</option>
                                        <option value="resolved">Đã hoàn thành</option>
                                    </select>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Desktop: table */}
                    <div className="hidden md:block rounded-[14px] overflow-hidden border" style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead style={{ backgroundColor: '#f8fafc' }}>
                                    <tr className="border-b" style={{ borderColor: '#e2e8f0' }}>
                                        <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Vấn đề</th>
                                        <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Phòng / Tòa nhà</th>
                                        <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Người báo cáo</th>
                                        <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Mức độ</th>
                                        <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Trạng thái</th>
                                        <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider text-right">Thao tác</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y" style={{ borderColor: '#e2e8f0' }}>
                                    {filtered.map((item) => (
                                        <tr key={item.request_id} className="hover:bg-[#faf8ff] transition-colors" style={{ borderColor: '#e2e8f0' }}>
                                            <td className="px-6 py-4 max-w-[280px]">
                                                <p className="text-sm font-semibold text-[#0c1a3a] line-clamp-2">{item.issue_description}</p>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-1.5 text-sm text-[#0c1a3a]">
                                                    <Building2 style={{ width: 14, height: 14, color: '#737686' }} />
                                                    {item.building_name} · Phòng {item.room_number}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-1.5 text-sm text-[#434655]">
                                                    <User style={{ width: 14, height: 14, color: '#737686' }} />
                                                    {item.tenant_name}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4"><SeverityBadge severity={item.ai_severity} /></td>
                                            <td className="px-6 py-4"><StatusBadge status={item.status} /></td>
                                            <td className="px-6 py-4 text-right">
                                                <select
                                                    value={item.status}
                                                    disabled={updatingId === item.request_id}
                                                    onChange={(e) => handleStatusChange(item.request_id, e.target.value)}
                                                    className="px-3 py-1.5 rounded-lg border text-[13px] font-semibold focus:outline-none focus:border-[#2563eb] disabled:opacity-50"
                                                    style={{ borderColor: '#e2e8f0' }}
                                                >
                                                    <option value="open">Chờ xử lý</option>
                                                    <option value="in_progress">Đang sửa chữa</option>
                                                    <option value="resolved">Đã hoàn thành</option>
                                                </select>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default Maintenance;
