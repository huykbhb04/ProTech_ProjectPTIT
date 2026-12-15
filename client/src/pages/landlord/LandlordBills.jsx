import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
    Download, Loader, Plus, Search, Bell,
    Receipt, Clock, CheckCircle, TriangleAlert, ChevronLeft, ChevronRight as ChevronRightIcon
} from 'lucide-react';
import api from '../../services/api';
import notificationService from '../../services/notificationService';
import CreateInvoiceModal from '../../components/landlord/CreateInvoiceModal';
import BillDetailModal from '../../components/landlord/BillDetailModal';

const TopAppBar = ({ unreadCount }) => (
    <header
        className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between px-4 md:px-6 z-30 border-b"
        style={{ backgroundColor: '#faf8ff', borderColor: '#e2e8f0' }}
    >
        <h2 className="text-[20px] font-semibold text-[#0c1a3a]">Hóa đơn</h2>
        <Link to="/landlord/notifications" className="p-1.5 rounded-full hover:bg-[#f1f4fb] transition-all relative">
            <Bell style={{ color: '#434655', width: 20, height: 20 }} />
            {unreadCount > 0 && <span className="absolute top-1 right-1 w-2 h-2 rounded-full border-2" style={{ backgroundColor: '#ba1a1a', borderColor: '#faf8ff' }} />}
        </Link>
    </header>
);

/* ── Stat Card ── */
const StatCard = ({ icon, iconBg, label, value, subtitle }) => (
    <div
        className="rounded-[14px] p-4 flex flex-col justify-between border hover:border-[#004ac6]/30 transition-colors"
        style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
    >
        <div className="flex justify-between items-start">
            <span className="text-sm font-semibold text-[#434655]">{label}</span>
            <div
                className="w-10 h-10 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: iconBg }}
            >
                {icon}
            </div>
        </div>
        <div className="mt-2">
            <p className="text-[24px] font-semibold text-[#0c1a3a] leading-7">{value}</p>
            {subtitle && <p className="text-[11.5px] text-[#737686] mt-1">{subtitle}</p>}
        </div>
    </div>
);

/* ── Filter Tab ── */
const FilterTab = ({ active, label, count, onClick }) => (
    <button
        onClick={onClick}
        className={`px-4 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap ${
            active
                ? 'bg-white text-[#0c1a3a] shadow-sm'
                : 'text-[#434655] hover:bg-white/50'
        }`}
    >
        {label} {count !== undefined && <span className="ml-1 opacity-60">({count})</span>}
    </button>
);

/* ── Pagination ── */
const Pagination = ({ currentPage, totalPages, onPageChange, total }) => {
    const pages = [];
    for (let i = 1; i <= Math.min(totalPages, 5); i++) pages.push(i);
    const start = total === 0 ? 0 : (currentPage - 1) * 10 + 1;
    const end = Math.min(currentPage * 10, total);

    return (
        <div className="flex items-center justify-between px-6 py-4 border-t" style={{ borderColor: '#e2e8f0', backgroundColor: '#f8fafc' }}>
            <span className="text-sm font-semibold text-[#434655]">
                Hiển thị {start} - {end} trên tổng số {total} hóa đơn
            </span>
            <div className="flex items-center gap-1">
                <button
                    onClick={() => onPageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                    className="p-2 rounded border hover:bg-[#f1f4fb] disabled:opacity-50 transition-colors"
                    style={{ borderColor: '#e2e8f0', backgroundColor: '#ffffff' }}
                >
                    <ChevronLeft style={{ width: 16, height: 16, color: '#737686' }} />
                </button>
                {pages.map(page => (
                    <button
                        key={page}
                        onClick={() => onPageChange(page)}
                        className={`w-8 h-8 rounded flex items-center justify-center text-sm font-semibold transition-colors ${
                            currentPage === page
                                ? 'text-white'
                                : 'border hover:bg-[#f1f4fb]'
                        }`}
                        style={currentPage === page
                            ? { backgroundColor: '#2563eb' }
                            : { borderColor: '#e2e8f0', backgroundColor: '#ffffff', color: '#737686' }
                        }
                    >
                        {page}
                    </button>
                ))}
                <button
                    onClick={() => onPageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    className="p-2 rounded border hover:bg-[#f1f4fb] disabled:opacity-50 transition-colors"
                    style={{ borderColor: '#e2e8f0', backgroundColor: '#ffffff' }}
                >
                    <ChevronRightIcon style={{ width: 16, height: 16, color: '#737686' }} />
                </button>
            </div>
        </div>
    );
};

/* ── Status Badge ── */
const StatusBadge = ({ status }) => {
    const statusMap = {
        paid: { label: 'Đã thu', bg: '#eef2ff', color: '#4f46e5' },
        confirmed: { label: 'Chưa thu', bg: '#e2e8f0', color: '#737686' },
        pending_approval: { label: 'Chờ duyệt', bg: '#fef3c7', color: '#d97706' },
        overdue: { label: 'Quá hạn', bg: '#fee2e2', color: '#dc2626' }
    };
    const s = statusMap[status] || { label: status, bg: '#e2e8f0', color: '#737686' };

    return (
        <span
            className="px-3 py-1 rounded-full text-[11.5px] font-semibold"
            style={{ backgroundColor: s.bg, color: s.color }}
        >
            {s.label}
        </span>
    );
};

const FILTERS = [
    { id: 'all', label: 'Tất cả' },
    { id: 'confirmed', label: 'Chưa thu' },
    { id: 'pending_approval', label: 'Chờ duyệt' },
    { id: 'paid', label: 'Đã thu' },
    { id: 'overdue', label: 'Quá hạn' },
];

const LandlordBills = () => {
    const navigate = useNavigate();
    // Link cũ /landlord/bills/:id vẫn mở thẳng popup chi tiết.
    const { id: linkedBillId } = useParams();
    const [pickedBillId, setOpenBillId] = useState(null);
    const openBillId = pickedBillId ?? linkedBillId;
    const [editBill, setEditBill] = useState(null);
    const [bills, setBills] = useState([]);
    const [stats, setStats] = useState({ total: 0, pending: 0, confirmed: 0, paid: 0, overdue: 0, totalRevenue: 0 });
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('all');
    const [searchTerm, setSearchTerm] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);

    useEffect(() => {
        notificationService.getNotifications()
            .then((list) => setUnreadCount((list || []).filter((n) => !n.is_read).length))
            .catch(() => {});
    }, []);

    const fetchBills = () => {
        setLoading(true);
        return api.get('/bills/landlord/list')
            .then(r => {
                setBills(r.data.bills || []);
                setStats(r.data.stats || { total: 0, pending: 0, confirmed: 0, paid: 0, overdue: 0, totalRevenue: 0 });
            })
            .catch(console.error)
            .finally(() => setLoading(false));
    };

    useEffect(() => { fetchBills(); }, []);

    const openCreateModal = () => setShowCreateModal(true);

    const closeDetail = useCallback(() => {
        setOpenBillId(null);
        if (linkedBillId) navigate('/landlord/bills', { replace: true });
    }, [linkedBillId, navigate]);

    // Sửa hóa đơn: form thay popup chi tiết, lưu hoặc hủy xong thì quay lại chi tiết.
    const startEdit = (bill) => {
        setEditBill(bill);
        closeDetail();
    };
    const finishEdit = () => {
        setOpenBillId(editBill.bill_id);
        setEditBill(null);
    };

    const filtered = bills.filter(b => {
        const matchesFilter = filter === 'all' ? true : b.status === filter;
        const matchesSearch = !searchTerm ||
            b.bill_id?.toString().includes(searchTerm) ||
            b.room_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            b.tenant_name?.toLowerCase().includes(searchTerm.toLowerCase());
        return matchesFilter && matchesSearch;
    });

    const paginated = filtered.slice((currentPage - 1) * 10, currentPage * 10);
    const totalPagesCalc = Math.ceil(filtered.length / 10) || 1;

    const fmtVND = n => Number(n || 0).toLocaleString('vi-VN') + ' đ';

    const handleExport = () => {
        const header = ['Mã hóa đơn', 'Phòng', 'Người thuê', 'Kỳ hóa đơn', 'Hạn thanh toán', 'Tổng tiền', 'Trạng thái'];
        const rows = filtered.map(b => [
            `INV-${new Date().getFullYear()}-${String(b.bill_id).padStart(3, '0')}`,
            b.room_number,
            b.tenant_name,
            new Date(b.billing_month).toLocaleDateString('vi-VN'),
            new Date(b.due_date).toLocaleDateString('vi-VN'),
            b.total_amount,
            b.status,
        ]);
        const csv = [header, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hoa-don-${new Date().toISOString().substring(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    // Calculate stats for display — tiền thực tính từ total_amount của hóa đơn, không hardcode
    const sumAmount = (statuses) => bills
        .filter(b => statuses.includes(b.status))
        .reduce((sum, b) => sum + parseFloat(b.total_amount || 0), 0);

    const displayStats = {
        revenue: stats.totalRevenue || 0,
        unpaid: stats.confirmed || 0,
        unpaidAmount: sumAmount(['confirmed']),
        paid: stats.paid || 0,
        overdue: stats.overdue || 0,
        overdueAmount: sumAmount(['overdue']),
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
            <TopAppBar unreadCount={unreadCount} />
            {/* Header */}
            <div className="flex items-end justify-between mb-6 mt-2">
                <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#737686] mb-1">Tài chính</p>
                    <h1 className="text-[24px] font-semibold text-[#0c1a3a] leading-8">Hóa đơn</h1>
                </div>
                <button
                    onClick={handleExport}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg text-[#4f46e5] text-sm font-semibold border hover:bg-[#4f46e5]/5 transition-colors"
                    style={{ borderColor: '#4f46e5' }}
                >
                    <Download style={{ width: 16, height: 16 }} />
                    Xuất báo cáo
                </button>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                <StatCard
                    icon={<Receipt style={{ color: '#2563eb', width: 18, height: 18 }} />}
                    iconBg="#eff4ff"
                    label="Tổng doanh thu"
                    value={fmtVND(displayStats.revenue)}
                    subtitle="Tổng tiền đã thu từ các hóa đơn"
                />
                <StatCard
                    icon={<Clock style={{ color: '#d97706', width: 18, height: 18 }} />}
                    iconBg="#fef3c7"
                    label="Chưa thu"
                    value={`${displayStats.unpaid} hóa đơn`}
                    subtitle={`Tổng: ${fmtVND(displayStats.unpaidAmount)}`}
                />
                <StatCard
                    icon={<CheckCircle style={{ color: '#4f46e5', width: 18, height: 18 }} />}
                    iconBg="#eef2ff"
                    label="Đã thu"
                    value={fmtVND(displayStats.revenue)}
                    subtitle={`${displayStats.paid} hóa đơn đã thu`}
                />
                <StatCard
                    icon={<TriangleAlert style={{ color: '#dc2626', width: 18, height: 18 }} />}
                    iconBg="#fee2e2"
                    label="Quá hạn"
                    value={fmtVND(displayStats.overdueAmount)}
                    subtitle={`${displayStats.overdue} hóa đơn trễ hạn`}
                />
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-1 p-1 rounded-full" style={{ backgroundColor: '#f1f4fb' }}>
                    {FILTERS.map(f => (
                        <FilterTab
                            key={f.id}
                            label={f.label}
                            active={filter === f.id}
                            onClick={() => { setFilter(f.id); setCurrentPage(1); }}
                        />
                    ))}
                </div>
                <div className="flex items-center gap-3">
                    {/* Search */}
                    <div className="relative">
                        <Search style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 16, height: 16, color: '#737686' }} />
                        <input
                            type="text"
                            placeholder="Tìm mã hóa đơn..."
                            value={searchTerm}
                            onChange={e => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                            className="pl-10 pr-4 py-2 rounded-lg border text-sm focus:outline-none transition-all"
                            style={{ borderColor: '#e2e8f0', backgroundColor: '#ffffff', width: 200 }}
                        />
                    </div>
                    <button
                        onClick={openCreateModal}
                        className="flex items-center gap-1 px-4 py-2 rounded-lg text-white text-sm font-semibold hover:opacity-90 transition-all"
                        style={{ backgroundColor: '#2563eb' }}
                    >
                        <Plus style={{ width: 16, height: 16 }} />
                        Tạo hóa đơn mới
                    </button>
                </div>
            </div>

            {/* Table */}
            <div className="rounded-[14px] overflow-hidden border" style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}>
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead style={{ backgroundColor: '#f8fafc' }}>
                            <tr className="border-b" style={{ borderColor: '#e2e8f0' }}>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Mã & Phòng</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Kỳ hóa đơn</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Người thuê</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Tổng tiền</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Trạng thái</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider text-right">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y" style={{ borderColor: '#e2e8f0' }}>
                            {loading ? (
                                <tr>
                                    <td colSpan="6" className="px-6 py-16 text-center">
                                        <Loader style={{ width: 24, height: 24 }} className="animate-spin text-[#e2e8f0] mx-auto" />
                                    </td>
                                </tr>
                            ) : paginated.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="px-6 py-16 text-center">
                                        <p className="text-sm font-semibold text-[#737686]">Không có hóa đơn nào</p>
                                    </td>
                                </tr>
                            ) : paginated.map(bill => (
                                <tr
                                    key={bill.bill_id}
                                    className="hover:bg-[#faf8ff] transition-colors cursor-pointer group"
                                    style={{ borderColor: '#e2e8f0' }}
                                    onClick={() => setOpenBillId(bill.bill_id)}
                                >
                                    <td className="px-6 py-4">
                                        <div className="flex flex-col">
                                            <span className="font-mono text-xs text-[#737686] tracking-tighter uppercase mb-0.5">
                                                INV-{new Date().getFullYear()}-{String(bill.bill_id).padStart(3, '0')}
                                            </span>
                                            <span className="font-bold text-[#0c1a3a]">Phòng {bill.room_number}</span>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="flex flex-col">
                                            <span className="font-bold text-[#0c1a3a]">
                                                Tháng {new Date(bill.billing_month).getMonth() + 1}/{new Date(bill.billing_month).getFullYear()}
                                            </span>
                                            <span className="text-xs text-[#737686]">Hạn: {new Date(bill.due_date).toLocaleDateString('vi-VN')}</span>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className="text-sm font-medium text-[#0c1a3a]">{bill.tenant_name}</span>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className="text-sm font-semibold text-[#0c1a3a]">{fmtVND(bill.total_amount)}</span>
                                    </td>
                                    <td className="px-6 py-4">
                                        <StatusBadge status={bill.status} />
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setOpenBillId(bill.bill_id); }}
                                            className="text-[#003b9e] text-sm font-semibold hover:underline decoration-2 underline-offset-4"
                                        >
                                            Chi tiết
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <Pagination
                    currentPage={currentPage}
                    totalPages={totalPagesCalc}
                    onPageChange={setCurrentPage}
                    total={filtered.length}
                />
            </div>

            {/* FAB */}
            <button
                onClick={openCreateModal}
                className="fixed bottom-6 right-6 w-14 h-14 rounded-full flex items-center justify-center shadow-lg hover:scale-105 transition-transform z-50"
                style={{ backgroundColor: '#2563eb', color: 'white' }}
            >
                <Plus style={{ width: 28, height: 28 }} />
            </button>

            {openBillId && (
                <BillDetailModal billId={openBillId} onClose={closeDetail} onChanged={fetchBills} onEdit={startEdit} />
            )}

            {editBill && (
                <CreateInvoiceModal bill={editBill} onClose={finishEdit} onCreated={fetchBills} />
            )}

            {showCreateModal && (
                <CreateInvoiceModal onClose={() => setShowCreateModal(false)} onCreated={fetchBills} />
            )}
        </div>
    );
};

export default LandlordBills;
