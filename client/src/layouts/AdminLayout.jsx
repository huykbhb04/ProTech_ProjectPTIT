import { useState } from 'react';
import './ManagementTheme.css';
import './AdminTheme.css';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { logout, reset } from '../features/auth/authSlice';
import { resetSavedListings } from '../features/savedListings/savedListingsSlice';
import useSidebarCounts from '../hooks/useSidebarCounts';
import NavBadge from '../components/layout/NavBadge';
import {
    Users, LogOut, Menu, X, Search, Palette, Folder,
    TrendingUp, Megaphone, DollarSign, Shield, ShieldCheck,
} from 'lucide-react';

// Same shell as the landlord and tenant sides: dark sidebar, same item style.
const MENU_ITEMS = [
    { path: '/admin/dashboard', label: 'Thống kê', icon: TrendingUp },
    { path: '/admin/categories', label: 'Quản lý danh mục', icon: Folder },
    { path: '/admin/users', label: 'Quản lý người dùng', icon: Users },
    { path: '/admin/reports', label: 'Quản lý phản ánh', icon: Shield },
    { path: '/admin/banners', label: 'Quản lý quảng cáo', icon: Megaphone },
    { path: '/admin/monetization', label: 'Cài đặt tiền tệ', icon: DollarSign },
    { path: '/admin/seo', label: 'Quản lý SEO', icon: Search },
    { path: '/admin/theme', label: 'Quản lý giao diện', icon: Palette },
];

const COUNT_KEYS = {
    '/admin/users': 'users',
    '/admin/reports': 'reports',
    '/admin/banners': 'banners',
};

const NavList = ({ onLinkClick, counts = {} }) => {
    const { pathname } = useLocation();
    return (
        <nav className="flex-1 overflow-y-auto py-2 px-3 space-y-1" aria-label="Menu quản trị">
            {MENU_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.path || pathname.startsWith(`${item.path}/`);
                return (
                    <Link
                        key={item.path}
                        to={item.path}
                        onClick={onLinkClick}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex items-center justify-between gap-3 px-3 py-2.5 transition-colors duration-200 ${
                            isActive ? 'text-white font-bold border-l-[3px] rounded-r-lg' : 'text-white/70 font-normal rounded-lg hover:bg-white/5 hover:text-white'
                        }`}
                        style={{
                            backgroundColor: isActive ? 'rgba(255,255,255,0.1)' : 'transparent',
                            borderLeftColor: isActive ? '#dbe1ff' : 'transparent',
                        }}
                    >
                        <span className="flex items-center gap-3">
                            <Icon style={{ width: 20, height: 20 }} />
                            <span className="text-[16px] leading-6">{item.label}</span>
                        </span>
                        <NavBadge count={counts[COUNT_KEYS[item.path]]} />
                    </Link>
                );
            })}
        </nav>
    );
};

const SidebarHeader = ({ showClose, onClose }) => (
    <div className="px-5 py-6">
        <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: '#2563eb' }}>
                    <ShieldCheck style={{ width: 22, height: 22, color: '#ffffff' }} />
                </div>
                <div className="flex flex-col">
                    <span className="text-[20px] font-bold leading-tight tracking-tight text-white">PropManage</span>
                    <span className="text-[12px] font-semibold leading-4" style={{ color: '#b4c5ff' }}>Hệ thống quản trị</span>
                </div>
            </div>
            {showClose && (
                <button onClick={onClose} aria-label="Đóng menu" className="p-1 text-white/60 hover:text-white">
                    <X style={{ width: 20, height: 20 }} />
                </button>
            )}
        </div>
    </div>
);

const AccountRow = ({ user, onLinkClick }) => {
    const name = user?.full_name || user?.fullName || 'Quản trị viên';
    return (
        <Link to="/admin/profile" onClick={onLinkClick} className="mx-4 mb-2 flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/5 transition-colors">
            <img
                src={user?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=2563eb&color=fff`}
                alt="" className="h-9 w-9 shrink-0 rounded-full object-cover"
            />
            <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-white">{name}</span>
                <span className="block text-xs font-medium" style={{ color: '#b4c5ff' }}>Quản trị viên</span>
            </span>
        </Link>
    );
};

const LogoutBtn = ({ onLogout }) => (
    <div className="px-4 pb-4">
        <button
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-red-300 hover:bg-red-500/10 transition-all"
        >
            <LogOut style={{ width: 18, height: 18 }} />
            <span className="text-sm font-semibold">Đăng xuất</span>
        </button>
    </div>
);

const AdminLayout = () => {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const { user } = useSelector((state) => state.auth);
    const counts = useSidebarCounts();

    const onLogout = () => {
        dispatch(logout()); dispatch(reset()); dispatch(resetSavedListings()); navigate('/');
    };

    return (
        <div className="management-shell admin-shell flex min-h-screen" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            <aside
                className="fixed left-0 top-0 h-full w-[260px] flex-col z-50 hidden md:flex border-r"
                style={{ backgroundColor: '#0c1a3a', borderColor: '#c3c6d7' }}
            >
                <SidebarHeader />
                <NavList counts={counts} />
                <AccountRow user={user} />
                <LogoutBtn onLogout={onLogout} />
            </aside>

            <div className="flex flex-1 flex-col min-h-screen min-w-0 md:ml-[260px]">
                <header
                    className="fixed top-0 left-0 right-0 flex h-16 items-center justify-between px-4 md:hidden z-40"
                    style={{ backgroundColor: '#0c1a3a' }}
                >
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: '#2563eb' }}>
                            <ShieldCheck style={{ width: 18, height: 18, color: '#ffffff' }} />
                        </div>
                        <span className="text-xl font-bold text-white">PropManage</span>
                    </div>
                    <button
                        onClick={() => setIsSidebarOpen(true)}
                        aria-label="Mở menu"
                        className="p-2 text-white/80 hover:bg-white/10 rounded-lg transition-all"
                    >
                        <Menu style={{ width: 24, height: 24 }} />
                    </button>
                </header>

                {isSidebarOpen && (
                    <div className="fixed inset-0 z-50 md:hidden">
                        <div className="absolute inset-0" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} onClick={() => setIsSidebarOpen(false)} />
                        <aside className="absolute left-0 top-0 h-full w-[260px] flex flex-col" style={{ backgroundColor: '#0c1a3a' }}>
                            <SidebarHeader showClose onClose={() => setIsSidebarOpen(false)} />
                            <NavList counts={counts} onLinkClick={() => setIsSidebarOpen(false)} />
                            <AccountRow user={user} onLinkClick={() => setIsSidebarOpen(false)} />
                            <LogoutBtn onLogout={onLogout} />
                        </aside>
                    </div>
                )}

                <main className="min-w-0 flex-1 pt-16 md:pt-0">
                    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 md:px-6 md:py-8">
                        <Outlet />
                    </div>
                </main>
            </div>
        </div>
    );
};

export default AdminLayout;
