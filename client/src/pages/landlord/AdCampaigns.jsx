import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import api from '../../services/api';
import notificationService from '../../services/notificationService';
import monetizationService from '../../services/monetizationService';
import {
    Plus, Eye, Trash2, RefreshCw, X, Bell,
    ChevronLeft, ChevronRight as ChevronRightIcon, Image, Download,
    TrendingUp, Search, UserRound, ChevronDown, ArrowUp, Timer, PlusCircle, Wallet, Filter
} from 'lucide-react';

const LIMIT = 10;

/* ── Helpers ── */
const formatVND = (n) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(n || 0);
const formatDateTime = (value) => value
    ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
    : 'Chưa xác định';
const getCampaignStatus = (campaign) => campaign.current_status || campaign.status;
const STATUS_OPTIONS = [
    { value: 'active', label: 'Đang chạy' },
    { value: 'pending', label: 'Đang duyệt' },
    { value: 'rejected', label: 'Từ chối' },
    { value: 'expired', label: 'Hết hạn' },
    { value: 'cancelled', label: 'Đã hủy' },
];

const Avatar = ({ src, size }) => (
    src ? (
        <img src={src} alt="" className="shrink-0 rounded-full border object-cover" style={{ width: size, height: size, borderColor: '#c3c6d7' }} />
    ) : (
        <span className="flex shrink-0 items-center justify-center rounded-full border" style={{ width: size, height: size, borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#2563eb' }}>
            <UserRound size={Math.round(size * 0.55)} />
        </span>
    )
);

const TopAppBar = ({ unreadCount, user, wallet, search, onSearchChange }) => (
    <header
        className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between gap-4 px-4 md:px-6 z-30 border-b"
        style={{ backgroundColor: '#faf8ff', borderColor: '#c3c6d7' }}
    >
        <div className="flex items-center gap-4 flex-1 min-w-0">
            <h2 className="text-[20px] font-semibold shrink-0" style={{ color: '#191b23' }}>Quảng cáo</h2>
            <div className="relative w-full max-w-sm hidden sm:block">
                <Search style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 16, height: 16, color: '#737686' }} />
                <input
                    value={search}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="Tìm kiếm chiến dịch..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg border text-[14px] focus:outline-none focus:border-[#2563eb]"
                    style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#191b23' }}
                />
            </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
            <Link to="/landlord/wallet" className="flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors hover:opacity-90" style={{ backgroundColor: '#dbe1ff', color: '#191b23' }} title="Số dư ví">
                <Wallet style={{ width: 16, height: 16 }} />
                <span className="text-[12px] font-semibold">{formatVND(wallet)}</span>
            </Link>
            <Link to="/landlord/notifications" className="p-1.5 rounded-full hover:bg-[#f1f4fb] transition-all relative">
                <Bell style={{ color: '#434655', width: 20, height: 20 }} />
                {unreadCount > 0 && <span className="absolute top-1 right-1 w-2 h-2 rounded-full border-2" style={{ backgroundColor: '#ba1a1a', borderColor: '#faf8ff' }} />}
            </Link>
            <div className="h-6 w-px" style={{ backgroundColor: '#c3c6d7' }} />
            <Link to="/landlord/profile" className="flex items-center gap-2 rounded-lg">
                <Avatar src={user?.avatar_url} size={32} />
            </Link>
        </div>
    </header>
);

/* ── Stat Card ── */
const StatCard = ({ label, value, subtitle, icon: Icon, tone = 'primary' }) => {
    const toneColor = tone === 'alert' ? '#a16207' : tone === 'muted' ? '#737686' : '#2563eb';
    return (
        <div className="bg-white rounded-xl border p-4" style={{ borderColor: '#c3c6d7' }}>
            <p className="text-[11.5px] text-[#737686] uppercase tracking-wider mb-1">{label}</p>
            <h3 className="text-[20px] font-bold" style={{ color: '#191b23' }}>{value}</h3>
            {subtitle && (
                <div className="flex items-center gap-1 mt-2" style={{ color: toneColor }}>
                    {Icon && <Icon style={{ width: 14, height: 14 }} />}
                    <span className="text-[11.5px] font-medium">{subtitle}</span>
                </div>
            )}
        </div>
    );
};

/* ── Dropdown Filter ── */
const DropdownFilter = ({ value, options, onChange }) => {
    const [isOpen, setIsOpen] = useState(false);
    const ref = useRef(null);
    useEffect(() => {
        const handleClickOutside = (e) => { if (ref.current && !ref.current.contains(e.target)) setIsOpen(false); };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);
    const activeLabel = options.find(o => o.value === value)?.label;
    return (
        <div className="relative" ref={ref}>
            <button onClick={() => setIsOpen(!isOpen)} className="flex items-center gap-1 px-3 py-2 rounded-lg border text-[14px] font-semibold hover:bg-[#f1f4fb] transition-colors" style={{ borderColor: '#c3c6d7', color: activeLabel ? '#191b23' : '#434655' }}>
                <Filter style={{ width: 16, height: 16 }} />
                {activeLabel || 'Bộ lọc'}
                <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} style={{ color: '#737686' }} />
            </button>
            {isOpen && (
                <div className="absolute right-0 top-full z-50 mt-1 w-44 rounded-lg border bg-white py-1 shadow-xl" style={{ borderColor: '#c3c6d7' }}>
                    <button onClick={() => { onChange(''); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-[#faf8ff]" style={{ color: '#737686' }}>Tất cả</button>
                    {options.map(opt => (
                        <button key={opt.value} onClick={() => { onChange(opt.value); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-[#faf8ff]" style={{ color: value === opt.value ? '#2563eb' : '#191b23', fontWeight: value === opt.value ? 600 : 400 }}>
                            {opt.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

/* ── Status Badge ── */
const StatusBadge = ({ status }) => {
    const statusMap = {
        active: { label: 'Đang chạy', bg: 'rgba(37, 99, 235, 0.1)', color: '#2563eb' },
        pending: { label: 'Đang duyệt', bg: 'rgba(234, 179, 8, 0.1)', color: '#a16207' },
        rejected: { label: 'Từ chối', bg: '#fee2e2', color: '#dc2626' },
        expired: { label: 'Hết hạn', bg: '#ededf9', color: '#737686' },
        cancelled: { label: 'Đã hủy', bg: '#ededf9', color: '#737686' }
    };
    const s = statusMap[status] || { label: status, bg: '#ededf9', color: '#737686' };
    return (
        <span className="px-3 py-1 rounded-full text-[11.5px] font-semibold" style={{ backgroundColor: s.bg, color: s.color }}>
            {s.label}
        </span>
    );
};

/* ── Pagination ── */
const Pagination = ({ currentPage, totalPages, onPageChange, total, pageSize }) => {
    const start = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
    const end = Math.min(currentPage * pageSize, total);
    const pages = Array.from({ length: totalPages }, (_, index) => index + 1);
    return (
    <div className="flex items-center justify-between px-6 py-4 border-t" style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe' }}>
        <span className="text-[11.5px] text-[#737686]">Hiển thị {start}–{end} trên {total} chiến dịch</span>
        <div className="flex items-center gap-1">
            <button onClick={() => onPageChange(currentPage - 1)} disabled={currentPage === 1}
                className="w-8 h-8 flex items-center justify-center rounded-md border hover:bg-white disabled:opacity-30"
                style={{ borderColor: '#c3c6d7' }}>
                <ChevronLeft style={{ width: 16, height: 16, color: '#737686' }} />
            </button>
            {pages.map(p => (
                <button key={p} onClick={() => onPageChange(p)}
                    className="w-8 h-8 rounded-md text-[11.5px] font-bold flex items-center justify-center transition-colors border"
                    style={currentPage === p
                        ? { backgroundColor: '#2563eb', color: 'white', borderColor: '#2563eb' }
                        : { borderColor: '#c3c6d7', backgroundColor: 'white', color: '#737686' }
                    }>
                    {p}
                </button>
            ))}
            <button onClick={() => onPageChange(currentPage + 1)} disabled={currentPage === totalPages}
                className="w-8 h-8 flex items-center justify-center rounded-md border hover:bg-white disabled:opacity-30"
                style={{ borderColor: '#c3c6d7' }}>
                <ChevronRightIcon style={{ width: 16, height: 16, color: '#737686' }} />
            </button>
        </div>
    </div>
    );
};

const AdCampaigns = () => {
    const { token, user } = useSelector((s) => s.auth);
    const tableRef = useRef(null);
    const [wallet, setWallet] = useState(0);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [showModal, setShowModal] = useState(false);
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [showRenewModal, setShowRenewModal] = useState(false);
    const [selectedCampaign, setSelectedCampaign] = useState(null);
    const [bannerServices, setBannerServices] = useState([]);
    const [landlordListings, setLandlordListings] = useState([]);
    const [previewImage, setPreviewImage] = useState('');
    const [formData, setFormData] = useState({ listing_id: '', type: 'home_banner', image_url: '', duration_days: 7 });
    const [renewData, setRenewData] = useState({ duration_days: 7 });
    const [submitting, setSubmitting] = useState(false);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);
    const [unreadCount, setUnreadCount] = useState(0);

    const fetchBannerServices = async () => {
        try {
            const res = await api.get('/monetization/premium-services');
            if (res.data) {
                const services = Array.isArray(res.data) ? res.data : [];
                // Trang này chỉ quản lý banner_requests (Trang chủ/Sidebar) — có quy trình duyệt
                // và vòng đời (pending/active/expired) riêng. Đẩy tin Nổi bật/Top/VIP là một tính
                // năng khác, áp dụng trực tiếp lên tin đăng, đã có giao diện riêng ở trang Tin đăng
                // (PromoteModal). Gộp chung 2 hệ thống vào bảng này trước đây gây lỗi thêm/sửa.
                setBannerServices(services.filter(s => s.is_active && (s.badge_type === 'home_banner' || s.badge_type === 'sidebar_banner')));
            }
        } catch (err) {
            console.error('Lỗi lấy danh sách dịch vụ banner', err);
        }
    };

    const safeParseImages = (images) => {
        if (!images) return [];
        if (Array.isArray(images)) return images;
        try {
            const parsed = JSON.parse(images);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    };

    const fetchLandlordActiveListings = async () => {
        try {
            const res = await api.get('/listings/landlord');
            const rows = Array.isArray(res.data) ? res.data : [];
            const activeRows = rows.filter((item) => item.status === 'active');
            const normalized = activeRows.map((item) => {
                const images = safeParseImages(item.images);
                return {
                    ...item,
                    images,
                    preview_image: images[0] || '',
                };
            });
            setLandlordListings(normalized);
        } catch (err) {
            console.error('Lỗi lấy danh sách listing active của landlord', err);
            setLandlordListings([]);
        }
    };

    const fetchRequests = useCallback(async (pageNum = 1) => {
        setLoading(true);
        try {
            const res = await api.get('/landlord/banners/my-requests', {
                params: { page: pageNum, limit: LIMIT }
            });
            const data = res.data;
            if (Array.isArray(data)) {
                setRequests(data);
                setTotal(data.length);
                setTotalPages(1);
            } else if (data.requests) {
                setRequests(data.requests || []);
                setTotal(data.total || 0);
                setTotalPages(data.totalPages || 1);
            } else {
                setRequests(Array.isArray(data.data) ? data.data : []);
                setTotal(data.total || 0);
                setTotalPages(data.totalPages || 1);
            }
            setPage(pageNum);
            setError(null);
        } catch (err) {
            setError(err.response?.data?.message || 'Có lỗi xảy ra khi lấy danh sách.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchRequests(page);
        fetchBannerServices();
        fetchLandlordActiveListings();
    }, [page]);

    useEffect(() => {
        notificationService.getNotifications()
            .then((list) => setUnreadCount((list || []).filter((n) => !n.is_read).length))
            .catch(() => {});
    }, []);

    useEffect(() => {
        if (!token) return;
        monetizationService.getWalletInfo(token)
            .then((w) => setWallet(w?.balance || 0))
            .catch(() => {});
    }, [token]);

    const scrollToTable = () => tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const displayedRequests = requests.filter((item) => {
        if (statusFilter && getCampaignStatus(item) !== statusFilter) return false;
        if (!search.trim()) return true;
        const term = search.trim().toLowerCase();
        return (item.listing_title || '').toLowerCase().includes(term) || String(item.request_id).includes(term);
    });

    const calculateFee = () => {
        const selected = bannerServices.find(s => s.badge_type === formData.type);
        const base = selected ? selected.price_per_day : 0;
        return base * formData.duration_days;
    };

    const calculateRenewFee = () => {
        const selected = bannerServices.find(s => s.badge_type === selectedCampaign?.type);
        const base = selected ? selected.price_per_day : 0;
        return base * renewData.duration_days;
    };

    const handleListingChange = (listingId) => {
        const selected = landlordListings.find((item) => String(item.listing_id) === String(listingId));
        const preview = selected?.preview_image || '';
        setFormData((prev) => ({
            ...prev,
            listing_id: listingId,
            image_url: preview,
        }));
        setPreviewImage(preview);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            const selected = landlordListings.find((item) => String(item.listing_id) === String(formData.listing_id));
            if (!selected) throw new Error('Vui lòng chọn một tin active hợp lệ');
            const payload = { ...formData, image_url: selected.preview_image || formData.image_url, fee_paid: calculateFee() };
            await api.post('/landlord/banners/request', payload);
            alert('Đăng ký chạy Quảng cáo thành công! Chờ Admin duyệt.');
            setShowModal(false);
            setFormData({ listing_id: '', type: 'home_banner', image_url: '', duration_days: 7 });
            setPreviewImage('');
            fetchRequests(page);
        } catch (err) {
            alert(err.response?.data?.message || 'Lỗi khi gửi yêu cầu.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleRenew = async () => {
        if (!selectedCampaign) return;
        setSubmitting(true);
        try {
            await api.put(`/landlord/banners/request/${selectedCampaign.request_id}/renew`, {
                duration_days: renewData.duration_days
            });
            alert('Gia hạn chiến dịch thành công!');
            setShowRenewModal(false);
            setSelectedCampaign(null);
            setRenewData({ duration_days: 7 });
            fetchRequests(page);
        } catch (err) {
            alert(err.response?.data?.message || 'Lỗi khi gia hạn.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (campaign) => {
        if (!confirm(`Bạn có chắc muốn hủy chiến dịch này?`)) return;
        try {
            await api.delete(`/landlord/banners/request/${campaign.request_id}`);
            alert('Hủy chiến dịch thành công!');
            fetchRequests(page);
        } catch (err) {
            alert(err.response?.data?.message || 'Lỗi khi hủy chiến dịch.');
        }
    };

    const handleExport = () => {
        const header = ['ID', 'Tin đăng', 'Loại banner', 'Trạng thái', 'Chi phí', 'Lượt xem', 'Ngày tạo'];
        const rows = displayedRequests.map(r => [
            r.request_id,
            r.listing_title || '',
            r.type === 'home_banner' ? 'Trang chủ' : 'Sidebar',
            getCampaignStatus(r),
            r.fee_paid,
            r.views || 0,
            formatDateTime(r.created_at),
        ]);
        const csv = [header, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `chien-dich-quang-cao-${new Date().toISOString().substring(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const openDetail = (campaign) => {
        setSelectedCampaign(campaign);
        setShowDetailModal(true);
    };

    const openRenew = (campaign) => {
        setSelectedCampaign(campaign);
        setRenewData({ duration_days: 7 });
        setShowRenewModal(true);
    };

    // Calculate stats from real API data only — no fabricated trends/CTR
    const activeCampaignList = requests.filter(r => getCampaignStatus(r) === 'active');
    const endingSoonCount = activeCampaignList.filter(r => {
        if (!r.end_date) return false;
        const daysLeft = (new Date(r.end_date) - Date.now()) / (1000 * 60 * 60 * 24);
        return daysLeft >= 0 && daysLeft <= 3;
    }).length;
    const totalViews = requests.reduce((sum, r) => sum + Number(r.views || 0), 0);
    const avgViews = requests.length > 0 ? Math.round(totalViews / requests.length) : 0;
    const stats = {
        totalBudget: formatVND(requests.reduce((sum, r) => sum + Number(r.fee_paid || 0), 0)),
        impressions: totalViews.toLocaleString('vi-VN'),
        activeCampaigns: activeCampaignList.length,
        endingSoon: endingSoonCount,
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
            <TopAppBar unreadCount={unreadCount} user={user} wallet={wallet} search={search} onSearchChange={setSearch} />
            {/* Hero Banner */}
            <div
                className="relative rounded-xl p-8 mb-6 overflow-hidden flex items-center mt-2"
                style={{
                    background: 'linear-gradient(to right, #003ea8, #2563eb)',
                    minHeight: '220px'
                }}
            >
                <div className="z-10 max-w-xl">
                    <h1 className="text-white text-[28px] font-bold mb-2">Tăng gấp 5 lần lượt xem</h1>
                    <p className="text-white/80 text-[16px] mb-6">
                        Tiếp cận hàng nghìn khách hàng tiềm năng đang tìm kiếm căn hộ mỗi ngày. Tối ưu hóa hiệu quả hiển thị chỉ với vài bước đơn giản.
                    </p>
                    <div className="flex gap-3">
                        <button
                            onClick={() => setShowModal(true)}
                            className="px-6 py-3 rounded-lg font-bold text-[14px] hover:opacity-90 transition-colors shadow-lg"
                            style={{ backgroundColor: 'white', color: '#2563eb' }}
                        >
                            Tạo chiến dịch
                        </button>
                        <button
                            onClick={scrollToTable}
                            className="px-6 py-3 rounded-lg font-bold text-[14px] border border-white/20 text-white hover:bg-white/20 transition-colors"
                            style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}
                        >
                            Tìm hiểu thêm
                        </button>
                    </div>
                </div>
                <div className="absolute right-0 top-0 h-full w-1/3 opacity-20 pointer-events-none">
                    <TrendingUp style={{ position: 'absolute', right: -40, bottom: -40, width: 240, height: 240, color: 'white' }} />
                </div>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                <StatCard
                    label="Tổng ngân sách"
                    value={stats.totalBudget}
                    icon={ArrowUp}
                    subtitle={stats.activeCampaigns > 0 ? `Từ ${stats.activeCampaigns} chiến dịch đang chạy` : 'Chưa có chiến dịch nào đang chạy'}
                />
                <StatCard
                    label="Lượt hiển thị"
                    value={stats.impressions}
                    icon={ArrowUp}
                    subtitle={requests.length > 0 ? `Trung bình ${avgViews.toLocaleString('vi-VN')} lượt/chiến dịch` : 'Chưa có dữ liệu'}
                />
                <StatCard
                    label="Chiến dịch đang chạy"
                    value={stats.activeCampaigns}
                    icon={Timer}
                    tone={stats.endingSoon > 0 ? 'alert' : 'muted'}
                    subtitle={stats.endingSoon > 0 ? `${stats.endingSoon} chiến dịch sắp kết thúc` : 'Không có chiến dịch sắp hết hạn'}
                />
                <StatCard
                    label="Tổng chiến dịch"
                    value={total}
                    icon={PlusCircle}
                    tone="muted"
                    subtitle="Tính trên toàn bộ tài khoản"
                />
            </div>

            {/* Error Alert */}
            {error && (
                <div className="mb-6 p-4 rounded-xl flex items-center gap-2" style={{ backgroundColor: '#fef2f2', color: '#dc2626' }}>
                    <Eye style={{ width: 20 }} /> {error}
                </div>
            )}

            {/* Table Section */}
            <div ref={tableRef} className="bg-white rounded-xl border overflow-hidden scroll-mt-24" style={{ borderColor: '#c3c6d7' }}>
                <div className="p-4 border-b flex justify-between items-center" style={{ borderColor: '#c3c6d7' }}>
                    <h3 className="text-[20px] font-bold" style={{ color: '#191b23' }}>Quản lý chiến dịch</h3>
                    <div className="flex gap-3">
                        <DropdownFilter value={statusFilter} options={STATUS_OPTIONS} onChange={setStatusFilter} />
                        <button onClick={handleExport} className="flex items-center gap-1 px-3 py-2 rounded-lg border text-[14px] font-semibold hover:bg-[#f1f4fb] transition-colors" style={{ borderColor: '#c3c6d7', color: '#434655' }}>
                            <Download style={{ width: 16, height: 16 }} />
                            Xuất báo cáo
                        </button>
                    </div>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead style={{ backgroundColor: '#f3f3fe' }}>
                            <tr>
                                <th className="px-6 py-4 text-[14px] font-bold text-[#434655]">Chiến dịch</th>
                                <th className="px-6 py-4 text-[14px] font-bold text-[#434655]">Loại Banner</th>
                                <th className="px-6 py-4 text-[14px] font-bold text-[#434655]">Hình ảnh</th>
                                <th className="px-6 py-4 text-[14px] font-bold text-[#434655]">Trạng thái</th>
                                <th className="px-6 py-4 text-[14px] font-bold text-[#434655]">Ngân sách</th>
                                <th className="px-6 py-4 text-[14px] font-bold text-[#434655]">Lượt xem</th>
                                <th className="px-6 py-4 text-[14px] font-bold text-[#434655]">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y" style={{ borderColor: '#c3c6d7' }}>
                            {loading ? (
                                <tr><td colSpan="7" className="px-6 py-16 text-center">Đang tải...</td></tr>
                            ) : displayedRequests.length === 0 ? (
                                <tr><td colSpan="7" className="px-6 py-16 text-center text-[#737686]">{requests.length === 0 ? 'Bạn chưa có chiến dịch nào.' : 'Không tìm thấy chiến dịch phù hợp.'}</td></tr>
                            ) : displayedRequests.map((item) => (
                                <tr key={item.request_id} className="hover:bg-[#faf8ff] transition-colors">
                                    <td className="px-6 py-4">
                                        <div className="font-semibold text-[14px]" style={{ color: '#191b23' }}>{item.listing_title || 'Tin đăng'}</div>
                                        <div className="text-[11.5px] text-[#737686]">ID: {item.request_id}</div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className="px-3 py-1 rounded-full text-[11.5px] font-bold"
                                            style={{ backgroundColor: item.type === 'home_banner' ? '#dbe1ff' : '#c7d3fd', color: '#191b23' }}>
                                            {item.type === 'home_banner' ? 'Trang chủ' : 'Sidebar'}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4">
                                        {item.image_url ? (
                                            <img src={item.image_url} alt="Banner" className="w-[80px] h-[45px] rounded-md object-cover border" style={{ borderColor: '#c3c6d7' }} />
                                        ) : (
                                            <div className="w-[80px] h-[45px] rounded-md border flex items-center justify-center" style={{ backgroundColor: '#f3f3fe', borderColor: '#c3c6d7' }}>
                                                <Image style={{ width: 20, height: 20, color: '#737686' }} />
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-6 py-4">
                                        <StatusBadge status={getCampaignStatus(item)} />
                                    </td>
                                    <td className="px-6 py-4 text-[14px] font-bold">{new Intl.NumberFormat('vi-VN').format(item.fee_paid)}đ/ngày</td>
                                    <td className="px-6 py-4 text-[14px]">{item.views || 0}</td>
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-1">
                                            <button onClick={() => openDetail(item)} className="p-2 rounded-md border hover:border-[#2563eb] hover:text-[#2563eb] transition-colors" style={{ borderColor: '#c3c6d7', color: '#737686' }} title="Xem chi tiết">
                                                <Eye style={{ width: 18, height: 18 }} />
                                            </button>
                                            <button onClick={() => openRenew(item)} className="p-2 rounded-md border hover:border-[#2563eb] hover:text-[#2563eb] transition-colors" style={{ borderColor: '#c3c6d7', color: '#737686' }} title="Gia hạn">
                                                <RefreshCw style={{ width: 18, height: 18 }} />
                                            </button>
                                            <button onClick={() => handleDelete(item)} className="p-2 rounded-md border hover:border-[#ba1a1a] hover:text-[#ba1a1a] transition-colors" style={{ borderColor: '#c3c6d7', color: '#737686' }} title="Hủy chiến dịch">
                                                <Trash2 style={{ width: 18, height: 18 }} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} total={total} pageSize={LIMIT} />
            </div>

            {/* FAB */}
            <button
                onClick={() => setShowModal(true)}
                className="fixed bottom-6 right-6 flex items-center gap-2 px-6 py-3 rounded-full shadow-xl hover:opacity-90 active:scale-95 transition-all z-50"
                style={{ backgroundColor: '#2563eb', color: 'white' }}
            >
                <Plus style={{ width: 20, height: 20 }} />
                <span className="text-[14px] font-bold">Chiến dịch mới</span>
            </button>

            {/* Modal Tạo chiến dịch */}
            {showModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/50" onClick={() => setShowModal(false)} />
                    <div className="relative bg-white rounded-[16px] w-full max-w-lg shadow-xl overflow-hidden" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
                        <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }}>
                            <h3 className="text-[20px] font-bold text-[#0c1a3a]">Mua Gói Quảng Cáo</h3>
                            <button onClick={() => setShowModal(false)} className="p-2 hover:bg-[#f1f4fb] rounded-lg transition-colors">
                                <X style={{ width: 20, height: 20, color: '#737686' }} />
                            </button>
                        </div>
                        <form onSubmit={handleSubmit} className="p-6 space-y-5">
                            <div>
                                <label className="block text-[14px] font-semibold text-[#0c1a3a] mb-2">Chọn tin đăng active</label>
                                <select
                                    required
                                    value={formData.listing_id}
                                    onChange={e => handleListingChange(e.target.value)}
                                    className="w-full px-4 py-3 rounded-lg border text-[14px] focus:outline-none focus:border-[#004ac6]"
                                    style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }}
                                >
                                    <option value="">-- Chọn một tin đang active --</option>
                                    {landlordListings.map((item) => (
                                        <option key={item.listing_id} value={item.listing_id}>
                                            {item.title} · {item.building_name} · Phòng {item.room_number} · {new Intl.NumberFormat('vi-VN').format(item.rent_price)}đ · active
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-1 gap-5 md:grid-cols-[140px_1fr]">
                                <div>
                                    <label className="block text-[14px] font-semibold text-[#0c1a3a] mb-2">Ảnh preview</label>
                                    <div className="w-full h-[120px] rounded-xl border overflow-hidden flex items-center justify-center" style={{ borderColor: '#e2e8f0', backgroundColor: '#f1f4fb' }}>
                                        {previewImage ? (
                                            <img src={previewImage} alt="Preview" className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="text-center px-4">
                                                <Image style={{ width: 28, height: 28, color: '#737686', margin: '0 auto 8px' }} />
                                                <p className="text-[11.5px] text-[#737686]">Ảnh đầu tiên của tin</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-[14px] font-semibold text-[#0c1a3a] mb-2">Vị trí banner</label>
                                        <select value={formData.type} onChange={e => setFormData({ ...formData, type: e.target.value })}
                                            className="w-full px-4 py-3 rounded-lg border text-[14px] focus:outline-none focus:border-[#004ac6]"
                                            style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }}>
                                            {bannerServices.length > 0 ? bannerServices.map((svc) => (
                                                <option key={svc.service_id} value={svc.badge_type}>{svc.name}</option>
                                            )) : (
                                                <><option value="home_banner">Banner Trang chủ</option><option value="sidebar_banner">Sidebar</option></>
                                            )}
                                        </select>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-[14px] font-semibold text-[#0c1a3a] mb-2">Số ngày</label>
                                            <input type="number" min="1" value={formData.duration_days}
                                                onChange={e => setFormData({ ...formData, duration_days: Number(e.target.value) })}
                                                className="w-full px-4 py-3 rounded-lg border text-[14px] focus:outline-none focus:border-[#004ac6]"
                                                style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }} />
                                        </div>
                                        <div className="p-4 rounded-xl flex flex-col justify-center" style={{ backgroundColor: '#eff4ff' }}>
                                            <span className="text-[11.5px] text-[#003b9e] uppercase font-semibold">Tổng thanh toán</span>
                                            <span className="text-[24px] font-bold text-[#004ac6]">{new Intl.NumberFormat('vi-VN').format(calculateFee())}đ</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <button type="submit" disabled={submitting || !formData.listing_id}
                                className="w-full py-3 rounded-lg text-white font-bold hover:opacity-90 transition disabled:opacity-50"
                                style={{ backgroundColor: '#2563eb' }}>
                                {submitting ? 'Đang xử lý...' : 'Thanh toán từ số dư ví'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal Chi tiết */}
            {showDetailModal && selectedCampaign && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/50" onClick={() => setShowDetailModal(false)} />
                    <div className="relative bg-white rounded-[16px] w-full max-w-lg shadow-xl overflow-hidden" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
                        <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }}>
                            <h3 className="text-[20px] font-bold text-[#0c1a3a]">Chi tiết chiến dịch</h3>
                            <button onClick={() => setShowDetailModal(false)} className="p-2 hover:bg-[#f1f4fb] rounded-lg">
                                <X style={{ width: 20, height: 20, color: '#737686' }} />
                            </button>
                        </div>
                        <div className="p-6 space-y-4">
                            <div className="flex justify-center mb-4">
                                {selectedCampaign.image_url ? (
                                    <img src={selectedCampaign.image_url} alt="Banner" className="w-full max-w-sm h-32 object-cover rounded-xl border" style={{ borderColor: '#e2e8f0' }} />
                                ) : (
                                    <div className="w-full max-w-sm h-32 rounded-xl border flex items-center justify-center" style={{ backgroundColor: '#f1f4fb', borderColor: '#e2e8f0' }}>
                                        <Image style={{ width: 48, height: 48, color: '#737686' }} />
                                    </div>
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <p className="text-[11.5px] text-[#737686] uppercase">Loại banner</p>
                                    <p className="font-bold text-[#0c1a3a]">{selectedCampaign.type === 'home_banner' ? 'Banner Trang Chủ' : 'Sidebar'}</p>
                                </div>
                                <div>
                                    <p className="text-[11.5px] text-[#737686] uppercase">Trạng thái hiện tại</p>
                                    <StatusBadge status={getCampaignStatus(selectedCampaign)} />
                                </div>
                                <div>
                                    <p className="text-[11.5px] text-[#737686] uppercase">Lượt xem tin</p>
                                    <p className="font-bold text-[#0c1a3a]">{Number(selectedCampaign.views || 0).toLocaleString('vi-VN')}</p>
                                </div>
                                <div>
                                    <p className="text-[11.5px] text-[#737686] uppercase">Thời lượng</p>
                                    <p className="font-bold text-[#0c1a3a]">{selectedCampaign.duration_days} ngày</p>
                                </div>
                                <div>
                                    <p className="text-[11.5px] text-[#737686] uppercase">Ngày tạo</p>
                                    <p className="font-bold text-[#0c1a3a]">{formatDateTime(selectedCampaign.created_at)}</p>
                                </div>
                                <div>
                                    <p className="text-[11.5px] text-[#737686] uppercase">Ngày hết hạn quảng cáo</p>
                                    <p className="font-bold text-[#0c1a3a]">{formatDateTime(selectedCampaign.end_date)}</p>
                                </div>
                                <div>
                                    <p className="text-[11.5px] text-[#737686] uppercase">Ngày hết hạn tin đăng</p>
                                    <p className="font-bold text-[#0c1a3a]">{formatDateTime(selectedCampaign.listing_expires_at)}</p>
                                </div>
                                <div>
                                    <p className="text-[11.5px] text-[#737686] uppercase">Chi phí</p>
                                    <p className="font-bold text-[#004ac6]">{formatVND(selectedCampaign.fee_paid)}</p>
                                </div>
                            </div>
                        </div>
                        <div className="flex gap-3 px-6 py-4 border-t" style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }}>
                            <button onClick={() => { setShowDetailModal(false); openRenew(selectedCampaign); }}
                                className="flex-1 py-3 rounded-lg text-white font-bold hover:opacity-90 transition" style={{ backgroundColor: '#2563eb' }}>
                                Gia hạn
                            </button>
                            <button onClick={() => { setShowDetailModal(false); handleDelete(selectedCampaign); }}
                                className="flex-1 py-3 rounded-lg text-white font-bold hover:opacity-90 transition" style={{ backgroundColor: '#dc2626' }}>
                                Xóa
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Gia hạn */}
            {showRenewModal && selectedCampaign && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/50" onClick={() => setShowRenewModal(false)} />
                    <div className="relative bg-white rounded-[16px] w-full max-w-md shadow-xl" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
                        <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }}>
                            <h3 className="text-[20px] font-bold text-[#0c1a3a]">Gia hạn chiến dịch</h3>
                            <button onClick={() => setShowRenewModal(false)} className="p-2 hover:bg-[#f1f4fb] rounded-lg">
                                <X style={{ width: 20, height: 20, color: '#737686' }} />
                            </button>
                        </div>
                        <div className="p-6 space-y-5">
                            <div className="p-4 rounded-xl" style={{ backgroundColor: '#faf8ff' }}>
                                <p className="text-[11.5px] text-[#737686] uppercase mb-1">Chiến dịch hiện tại</p>
                                <p className="font-bold text-[#0c1a3a]">{selectedCampaign.type === 'home_banner' ? 'Banner Trang Chủ' : 'Sidebar'}</p>
                                <p className="text-[14px] text-[#737686]">{selectedCampaign.duration_days} ngày - {new Intl.NumberFormat('vi-VN').format(selectedCampaign.fee_paid)}đ</p>
                            </div>
                            <div>
                                <label className="block text-[14px] font-semibold text-[#0c1a3a] mb-2">Số ngày gia hạn thêm</label>
                                <input type="number" min="1" value={renewData.duration_days}
                                    onChange={e => setRenewData({ duration_days: Number(e.target.value) })}
                                    className="w-full px-4 py-3 rounded-lg border text-[14px] focus:outline-none focus:border-[#004ac6]"
                                    style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }} />
                            </div>
                            <div className="p-4 rounded-xl" style={{ backgroundColor: '#eff4ff' }}>
                                <div className="flex justify-between items-center">
                                    <span className="font-bold text-[#003b9e]">Thanh toán thêm:</span>
                                    <span className="text-[20px] font-bold text-[#004ac6]">{new Intl.NumberFormat('vi-VN').format(calculateRenewFee())}đ</span>
                                </div>
                            </div>
                        </div>
                        <div className="flex gap-3 px-6 py-4 border-t" style={{ borderColor: '#e2e8f0', backgroundColor: '#faf8ff' }}>
                            <button onClick={() => setShowRenewModal(false)} className="flex-1 py-3 rounded-lg border font-bold hover:bg-[#f1f4fb] transition" style={{ borderColor: '#e2e8f0', color: '#434655' }}>Hủy</button>
                            <button onClick={handleRenew} disabled={submitting} className="flex-1 py-3 rounded-lg text-white font-bold hover:opacity-90 transition disabled:opacity-50" style={{ backgroundColor: '#2563eb' }}>
                                {submitting ? 'Đang xử lý...' : 'Xác nhận gia hạn'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdCampaigns;
