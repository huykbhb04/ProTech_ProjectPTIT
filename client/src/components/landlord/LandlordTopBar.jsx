import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { UserRound } from 'lucide-react';
import NotificationDropdown from '../layout/NotificationDropdown';

// Tên hiển thị ở bên trái: đúng tên mục đang chọn ở thanh bên.
const SECTION_TITLES = [
    ['/landlord/dashboard', 'Tổng quan'],
    ['/landlord/notifications', 'Thông báo'],
    ['/landlord/properties', 'Tòa nhà'],
    ['/landlord/listings', 'Tin đăng'],
    ['/landlord/bookings', 'Lịch xem'],
    ['/landlord/messages', 'Tin nhắn'],
    ['/landlord/contracts', 'Hợp đồng'],
    ['/landlord/bills', 'Hóa đơn'],
    ['/landlord/wallet', 'Thu chi'],
    ['/landlord/campaigns', 'Quảng cáo'],
    ['/landlord/maintenance', 'Bảo trì'],
];

const Avatar = ({ src, size = 36 }) => (
    src ? (
        <img src={src} alt="" className="shrink-0 rounded-full border object-cover" style={{ width: size, height: size, borderColor: '#c3c6d7' }} />
    ) : (
        <span className="flex shrink-0 items-center justify-center rounded-full border" style={{ width: size, height: size, borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#2563eb' }}>
            <UserRound size={Math.round(size * 0.55)} />
        </span>
    )
);

/**
 * Header chung của các trang chủ nhà.
 * Trái: tên mục đang mở (+ `children` nếu trang có ô tìm kiếm riêng).
 * Phải: `actions` của trang, chuông thông báo (hiện popup ngay tại góc), ảnh đại diện dẫn tới hồ sơ.
 */
const LandlordTopBar = ({ title, children, actions }) => {
    const { pathname } = useLocation();
    const { user } = useSelector((state) => state.auth);
    const section = SECTION_TITLES.find(([path]) => pathname === path || pathname.startsWith(`${path}/`));
    const name = user?.full_name || user?.fullName || 'Chủ nhà';

    return (
        <header
            className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between gap-4 px-4 md:px-6 z-30 border-b"
            style={{ backgroundColor: '#faf8ff', borderColor: '#c3c6d7' }}
        >
            <div className="flex min-w-0 flex-1 items-center gap-6">
                <h1 className="shrink-0 whitespace-nowrap text-[20px] font-semibold tracking-tight md:text-[24px] md:leading-8" style={{ color: '#191b23' }}>
                    {title || section?.[1] || 'Quản lý'}
                </h1>
                {children}
            </div>
            <div className="flex shrink-0 items-center gap-3">
                {actions}
                {user && <NotificationDropdown user={user} />}
                <div className="mx-1 h-6 w-px" style={{ backgroundColor: '#c3c6d7' }} />
                <Link to="/landlord/profile" title="Hồ sơ cá nhân" className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-[#f3f3fe]">
                    <Avatar src={user?.avatar_url} />
                    <div className="hidden text-left sm:block">
                        <p className="max-w-[160px] truncate text-[14px] font-medium leading-tight" style={{ color: '#191b23' }}>{name}</p>
                        <p className="text-[12px] font-normal" style={{ color: '#434655' }}>Chủ nhà</p>
                    </div>
                </Link>
            </div>
        </header>
    );
};

export default LandlordTopBar;
