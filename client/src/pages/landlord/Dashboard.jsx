import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
    TrendingUp, Home, Users, TriangleAlert,
    Receipt, CheckCircle, Bell, User,
    Building2,
    Star, Calendar
} from 'lucide-react';
import notificationService from '../../services/notificationService';
import statisticsService from '../../services/statisticsService';
import { Spinner } from '../../components/ui';
import ReputationModal from '../../components/landlord/ReputationModal';

/* ── Page Header ── */
const PageHeader = ({ label, title, description, actions }) => (
    <div className="mb-6">
        <div className="flex items-end justify-between">
            <div>
                {label && <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#737686] mb-1">{label}</p>}
                <h1 className="text-[24px] font-semibold text-[#0c1a3a] leading-8">{title}</h1>
                {description && <p className="text-sm text-[#434655] mt-1">{description}</p>}
            </div>
            {actions && <div className="flex gap-2">{actions}</div>}
        </div>
    </div>
);

/* ── Alert Banner ── */
const AlertBanner = ({ type = 'warning', message, actionText, onAction }) => {
    const colors = {
        warning: { bg: '#fffbeb', border: '#f59e0b', text: '#0c1a3a', icon: '#f59e0b' },
        info: { bg: '#eff6ff', border: '#3b82f6', text: '#1e40af', icon: '#3b82f6' },
        error: { bg: '#fef2f2', border: '#ef4444', text: '#991b1b', icon: '#ef4444' },
    };
    const c = colors[type] || colors.warning;

    return (
        <div
            className="rounded-[10px] p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-6 border-l-4"
            style={{ backgroundColor: c.bg, borderLeftColor: c.border }}
        >
            <div className="flex items-center gap-3">
                <TriangleAlert size={20} className="shrink-0" style={{ color: c.icon }} />
                <span className="text-sm font-medium" style={{ color: c.text }}>{message}</span>
            </div>
            {actionText && onAction && (
                <button
                    onClick={onAction}
                    className="self-end sm:self-auto shrink-0 whitespace-nowrap text-[#004ac6] font-bold text-sm hover:underline"
                >
                    {actionText}
                </button>
            )}
        </div>
    );
};

/* ── Stat Card ── */
const StatCard = ({ icon, iconBg, iconColor, trend, label, value, suffix = '' }) => (
    <div
        className="rounded-[14px] p-4 flex flex-col justify-between h-32 border"
        style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
    >
        <div className="flex justify-between items-start">
            <div
                className="p-1.5 rounded-lg"
                style={{ backgroundColor: iconBg }}
            >
                {icon}
            </div>
            {trend && (
                <span className="text-xs font-semibold" style={{ color: iconColor }}>
                    {trend}
                </span>
            )}
        </div>
        <div>
            <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#737686]">
                {label}
            </p>
            <p className="text-[20px] font-semibold text-[#0c1a3a] leading-7">
                {value}{suffix}
            </p>
        </div>
    </div>
);

/* ── Featured Revenue Box ── */
const RevenueBox = ({ amount, progress, goalLabel }) => (
    <div
        className="rounded-[14px] p-5 relative overflow-hidden border"
        style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
    >
        <div className="relative z-10">
            <p className="text-sm font-semibold text-[#434655] mb-1">Tổng thu tháng này</p>
            <h2 className="text-[28px] sm:text-[36px] font-bold text-[#004ac6] leading-tight break-words">
                {amount}
            </h2>
            <div className="mt-4 flex items-center gap-3">
                <div className="h-2 flex-1 max-w-48 rounded-full overflow-hidden" style={{ backgroundColor: '#f1f4fb' }}>
                    <div
                        className="h-full rounded-full"
                        style={{ width: `${progress}%`, backgroundColor: '#004ac6' }}
                    />
                </div>
                <span className="text-[11.5px] text-[#737686]">{goalLabel}</span>
            </div>
        </div>
        <div
            className="absolute right-0 top-0 h-full w-1/3 opacity-5 pointer-events-none flex items-center justify-center"
        >
            <TrendingUp style={{ width: 120, height: 120, color: '#004ac6' }} />
        </div>
    </div>
);

/* ── Activity Item ── */
const ActivityItem = ({ icon, title, subtitle, time, onClick }) => (
    <div
        className="px-4 md:px-6 py-4 flex items-center gap-3 md:gap-4 cursor-pointer hover:bg-[#faf8ff] transition-colors border-b"
        style={{ borderColor: '#e2e8f0' }}
        onClick={onClick}
    >
        <div
            className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center"
            style={{ backgroundColor: '#f1f4fb' }}
        >
            {icon}
        </div>
        <div className="flex-1 min-w-0 break-words">
            <p className="text-sm font-medium text-[#0c1a3a]">{title}</p>
            <p className="text-[11.5px] text-[#737686]">{subtitle}</p>
        </div>
        <span className="shrink-0 whitespace-nowrap text-[11.5px] text-[#737686]">{time}</span>
    </div>
);

/* ── Quick Access Button ── */
const QuickAccessBtn = ({ icon, label, onClick }) => (
    <button
        onClick={onClick}
        className="rounded-[14px] p-4 flex flex-col items-center justify-center gap-2 hover:bg-[#f0fdf8] transition-all border-dashed"
        style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
    >
        {icon}
        <span className="text-sm font-bold text-[#0c1a3a]">{label}</span>
    </button>
);

/* ── Portfolio summary ── */
const PortfolioSummary = ({ totalBuildings, totalRooms, occupiedRooms }) => (
    <div className="rounded-[14px] border bg-white p-5" style={{ borderColor: '#e2e8f0' }}>
        <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0c1a3a]">Danh mục đang quản lý</h3>
            <Building2 style={{ color: '#737686', width: 20, height: 20 }} />
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
            <div><p className="text-xl font-bold text-[#004ac6]">{totalBuildings}</p><p className="text-[11px] text-[#737686]">Tòa nhà</p></div>
            <div><p className="text-xl font-bold text-[#0c1a3a]">{totalRooms}</p><p className="text-[11px] text-[#737686]">Tổng phòng</p></div>
            <div><p className="text-xl font-bold text-emerald-600">{occupiedRooms}</p><p className="text-[11px] text-[#737686]">Đang thuê</p></div>
        </div>
    </div>
);

/* ── Reputation Score Card ── */
const ReputationScoreCard = ({ score = 100, onShowHistory }) => {
    let badgeClass = 'bg-[#10b981]'; // green
    let ringColor = '#10b981';
    let text = 'Rất uy tín';
    let desc = 'Tin đăng của bạn đang được ưu tiên hiển thị ở vị trí cao trong kết quả tìm kiếm.';

    if (score < 50) {
        badgeClass = 'bg-red-500';
        ringColor = '#ef4444';
        text = 'Cảnh báo/Hạn chế';
        desc = 'Điểm uy tín của bạn quá thấp. Tài khoản đã bị hạn chế đăng tin mới.';
    } else if (score < 70) {
        badgeClass = 'bg-amber-500';
        ringColor = '#f59e0b';
        text = 'Trung bình';
        desc = 'Tin đăng có thể bị giảm hiển thị. Vui lòng cải thiện chất lượng phục vụ và thông tin.';
    } else if (score < 90) {
        badgeClass = 'bg-[#3b82f6]'; // blue
        ringColor = '#3b82f6';
        text = 'Khá uy tín';
        desc = 'Tin đăng hiển thị bình thường trên trang chủ.';
    }

    return (
        <div
            className="rounded-[14px] p-5 text-white"
            style={{ backgroundColor: '#0c1a3a' }}
        >
            <p className="text-[11.5px] font-semibold uppercase tracking-wider text-white/50 mb-3">Thang điểm uy tín</p>
            <div className="flex items-center gap-4">
                <div className="relative flex items-center justify-center shrink-0">
                    <svg className="w-16 h-16 transform -rotate-90">
                        <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
                        <circle cx="32" cy="32" r="26" fill="none" stroke={ringColor} strokeWidth="5"
                                strokeDasharray={163.36}
                                strokeDashoffset={163.36 - (score / 100) * 163.36}
                                strokeLinecap="round" />
                    </svg>
                    <span className="absolute text-base font-bold text-white">{score}</span>
                </div>

                <div className="min-w-0">
                    <span className={`inline-block text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${badgeClass}`}>
                        {text}
                    </span>
                    <p className="mt-2 text-sm text-white/60 leading-relaxed">
                        {desc}
                    </p>
                    <button type="button" onClick={onShowHistory} className="mt-2 text-sm font-semibold text-[#93b4ff] underline-offset-2 hover:underline">
                        Xem lịch sử điểm
                    </button>
                </div>
            </div>
        </div>
    );
};

/* ── Top App Bar ── */
const TopAppBar = ({ unreadCount = 0 }) => {
    return (
        <header
            className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between px-4 md:px-6 z-30 border-b"
            style={{
                backgroundColor: '#faf8ff',
                borderColor: '#e2e8f0'
            }}
        >
            <div className="flex items-center gap-8">
                <h2 className="whitespace-nowrap text-lg sm:text-[20px] font-semibold text-[#0c1a3a]">Trang chủ</h2>
                <div className="hidden lg:flex gap-6">
                    <Link to="/landlord/properties" className="text-[#004ac6] font-bold border-b-2 border-[#004ac6] pb-1 text-sm">
                        Tất cả tòa nhà
                    </Link>
                    <Link to="/landlord/bills" className="text-[#434655] font-medium hover:text-[#004ac6] transition-all text-sm">
                        Hóa đơn
                    </Link>
                </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-4">
                <div className="flex items-center gap-1 sm:gap-2">
                    <Link to="/landlord/notifications" className="p-1.5 rounded-full hover:bg-[#f1f4fb] transition-all relative">
                        <Bell style={{ color: '#434655', width: 22, height: 22 }} />
                        {unreadCount > 0 && (
                            <span
                                className="absolute top-1 right-1 w-2 h-2 rounded-full border-2"
                                style={{ backgroundColor: '#ba1a1a', borderColor: '#faf8ff' }}
                            />
                        )}
                    </Link>
                    <Link to="/landlord/profile" className="p-1.5 rounded-full hover:bg-[#f1f4fb] transition-all">
                        <User style={{ color: '#434655', width: 22, height: 22 }} />
                    </Link>
                </div>
                <Link
                    to="/landlord/properties"
                    className="whitespace-nowrap text-white px-3 sm:px-4 py-1.5 rounded-lg text-sm font-semibold hover:opacity-90 transition-all"
                    style={{ backgroundColor: '#2563eb' }}
                >
                    + <span className="max-[359px]:hidden">Thêm </span>tòa nhà
                </Link>
            </div>
        </header>
    );
};

const LandlordDashboard = () => {
    const navigate = useNavigate();
    const { user } = useSelector(state => state.auth);
    const [notifications, setNotifications] = useState([]);
    const [stats, setStats] = useState(null);
    const [showReputation, setShowReputation] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true);
            try {
                const [notis, statsData] = await Promise.all([
                    notificationService.getNotifications().catch(() => []),
                    statisticsService.getOverviewStats().catch(() => null)
                ]);
                setNotifications(notis.slice(0, 6));
                setStats(statsData?.stats || null);
            } catch (err) {
                console.error(err);
                setStats(null);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, []);

    const getUserName = () => {
        if (!user) return 'Chủ nhà';
        const name = user.full_name || user.name || user.email || 'Chủ nhà';
        return name.split(' ').pop() || name;
    };

    const fmt = (n) => {
        if (!n) return '0';
        if (n >= 1e9) return (n / 1e9).toFixed(1) + ' Tỷ';
        if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
        return new Intl.NumberFormat('vi-VN').format(n);
    };

    const fmtVND = (n) => {
        if (!n) return '0 VNĐ';
        return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(n);
    };

    const formatTime = (d) => {
        const diff = Math.floor((Date.now() - new Date(d)) / 60000);
        if (diff < 60) return `${diff} phút trước`;
        if (diff < 1440) return `${Math.floor(diff / 60)} giờ trước`;
        return new Date(d).toLocaleDateString('vi-VN');
    };

    const unread = notifications.filter(n => !n.is_read).length;
    const tasksToday = (stats?.pendingBookings || 0) + (stats?.openRequests || 0) + (stats?.pendingBills || 0);

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <Spinner size="lg" />
            </div>
        );
    }

    return (
        <div
            className="min-h-screen px-4 md:px-6 pb-20 pt-20"
            style={{
                backgroundColor: '#faf8ff',
                fontFamily: "'Be Vietnam Pro', sans-serif",
                maxWidth: '1280px',
                margin: '0 auto'
            }}
        >
            {/* Top App Bar */}
            <TopAppBar unreadCount={unread} />

            {/* Welcome Header */}
            <section className="flex flex-col gap-1 sm:flex-row sm:justify-between sm:items-end mt-4 sm:mt-0 mb-6">
                <div>
                    <h1 className="text-2xl sm:text-[32px] font-bold text-[#0c1a3a] leading-8 sm:leading-10 tracking-tight">
                        Xin chào, {getUserName()}
                    </h1>
                    <p className="text-sm text-[#434655]">
                        Chào mừng trở lại! {tasksToday > 0
                            ? `Hôm nay bạn có ${tasksToday} công việc cần xử lý.`
                            : 'Chúc bạn một ngày làm việc hiệu quả.'}
                    </p>
                </div>
                <div className="sm:text-right">
                    <p className="text-sm text-[#737686] font-medium">
                        {new Date().toLocaleDateString('vi-VN', {
                            weekday: 'long',
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric'
                        })}
                    </p>
                </div>
            </section>

            {/* Alert Banner */}
            {stats?.reputationScore !== undefined && stats.reputationScore < 50 && (
                <AlertBanner
                    type="error"
                    message={`Cảnh báo: Điểm uy tín của bạn hiện đang là ${stats.reputationScore}/100. Tài khoản bị hạn chế đăng thêm tin mới do điểm dưới 50!`}
                    actionText="Xem hồ sơ"
                    onAction={() => navigate('/landlord/profile')}
                />
            )}
            {stats?.openRequests > 0 && (
                <AlertBanner
                    type="warning"
                    message={`Có ${stats.openRequests} yêu cầu bảo trì đang chờ xử lý.`}
                />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column: Stats & Revenue */}
                <div className="min-w-0 lg:col-span-8 space-y-6">
                    {/* Stats Grid */}
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
                        <StatCard
                            icon={<TrendingUp style={{ color: '#004ac6', width: 18, height: 18 }} />}
                            iconBg="#eff4ff"
                            iconColor="#004ac6"
                            trend={stats?.revenueGrowthPercent == null ? 'Chưa đủ dữ liệu' : `${stats.revenueGrowthPercent >= 0 ? '+' : ''}${stats.revenueGrowthPercent}%`}
                            label="Doanh thu tháng"
                            value={fmt(stats?.monthlyRevenue || 0)}
                        />
                        <StatCard
                            icon={<Home style={{ color: '#16a34a', width: 18, height: 18 }} />}
                            iconBg="#f0fdf4"
                            iconColor="#16a34a"
                            trend={`${stats?.occupancyRate ?? 0}%`}
                            label="Phòng trống"
                            value={stats?.vacantRooms || 0}
                            suffix=" Phòng"
                        />
                        <StatCard
                            icon={<Users style={{ color: '#4f46e5', width: 18, height: 18 }} />}
                            iconBg="#eef2ff"
                            iconColor="#4f46e5"
                            trend={stats?.pendingBookings ? `${stats.pendingBookings} chờ` : 'Không có'}
                            label="Khách thuê"
                            value={stats?.totalTenants?.toLocaleString() || '0'}
                        />
                        <StatCard
                            icon={<TriangleAlert style={{ color: '#f59e0b', width: 18, height: 18 }} />}
                            iconBg="#fffbeb"
                            iconColor="#f59e0b"
                            trend={stats?.urgentRequests ? `${stats.urgentRequests} khẩn` : 'Bình thường'}
                            label="Bảo trì"
                            value={stats?.openRequests || 0}
                            suffix=" Yêu cầu"
                        />
                    </div>

                    {/* Featured Revenue Box */}
                    <RevenueBox
                        amount={fmtVND(stats?.monthlyRevenue || 0)}
                        progress={stats?.previousMonthRevenue ? Math.min(100, Math.max(0, Math.round((stats.monthlyRevenue / stats.previousMonthRevenue) * 100))) : 0}
                        goalLabel={stats?.previousMonthRevenue ? 'so với tháng trước' : 'Chưa đủ dữ liệu so sánh'}
                    />

                    {/* Recent Activity */}
                    <div
                        className="rounded-[14px] overflow-hidden border"
                        style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
                    >
                        <div
                            className="px-6 py-4 border-b flex justify-between items-center"
                            style={{ borderColor: '#e2e8f0' }}
                        >
                            <h3 className="text-sm font-bold text-[#0c1a3a]">Hoạt động gần đây</h3>
                            <Link
                                to="/landlord/notifications"
                                className="text-[#004ac6] text-[11.5px] font-bold hover:underline"
                            >
                                Xem tất cả
                            </Link>
                        </div>
                        <div>
                            {notifications.length > 0 ? notifications.map((n, i) => {
                                const iconMap = {
                                    booking: { icon: Calendar, color: '#004ac6' },
                                    bill: { icon: CheckCircle, color: '#16a34a' },
                                    alert: { icon: TriangleAlert, color: '#f59e0b' },
                                };
                                const { icon: Icon, color } = iconMap[n.type] || { icon: Receipt, color: '#004ac6' };

                                return (
                                    <ActivityItem
                                        key={n.noti_id || i}
                                        icon={<Icon style={{ color, width: 18, height: 18 }} />}
                                        title={n.title || n.body?.substring(0, 50)}
                                        subtitle={n.body?.substring(0, 100)}
                                        time={formatTime(n.created_at)}
                                        onClick={() => navigate('/landlord/notifications')}
                                    />
                                );
                            }) : (
                                <div className="px-6 py-10 text-center text-sm text-[#737686]">Chưa có hoạt động mới.</div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Right Column: Quick Access & Trends */}
                <div className="min-w-0 lg:col-span-4 space-y-6">
                    {/* Quick Access Grid */}
                    <div className="grid grid-cols-2 gap-4">
                        <QuickAccessBtn
                            icon={<Building2 style={{ color: '#004ac6', width: 32, height: 32 }} />}
                            label="Quản lý phòng"
                            onClick={() => navigate('/landlord/properties')}
                        />
                        <QuickAccessBtn
                            icon={<Calendar style={{ color: '#004ac6', width: 32, height: 32 }} />}
                            label="Lịch xem phòng"
                            onClick={() => navigate('/landlord/bookings')}
                        />
                        <QuickAccessBtn
                            icon={<Receipt style={{ color: '#004ac6', width: 32, height: 32 }} />}
                            label="Tạo hóa đơn"
                            onClick={() => navigate('/landlord/bills')}
                        />
                        <QuickAccessBtn
                            icon={<Bell style={{ color: '#004ac6', width: 32, height: 32 }} />}
                            label="Thông báo"
                            onClick={() => navigate('/landlord/notifications')}
                        />
                    </div>

                    {/* Building Overview Map */}
                    <PortfolioSummary
                        totalBuildings={stats?.totalBuildings || 0}
                        totalRooms={stats?.totalRooms || 0}
                        occupiedRooms={stats?.occupiedRooms || 0}
                    />

                    {/* Landlord Reputation Score */}
                    <ReputationScoreCard score={stats?.reputationScore} onShowHistory={() => setShowReputation(true)} />
                </div>
            </div>

            {showReputation && <ReputationModal onClose={() => setShowReputation(false)} />}
        </div>
    );
};

export default LandlordDashboard;
