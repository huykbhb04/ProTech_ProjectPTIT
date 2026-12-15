import { useEffect, useState } from 'react';
import './ManagementTheme.css';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { logout, reset } from '../features/auth/authSlice';
import { fetchSavedIds, resetSavedListings } from '../features/savedListings/savedListingsSlice';
import chatService from '../services/chatService';
import chatSocket from '../services/chatSocket';
import useSidebarCounts from '../hooks/useSidebarCounts';
import NavBadge from '../components/layout/NavBadge';
import NotificationDropdown from '../components/layout/NotificationDropdown';
import {
    LayoutDashboard, Home, FileText, Receipt, Calendar, Search, Users, Heart,
    MessageSquare, User, LogOut, Menu, X,
} from 'lucide-react';

// Same shell as the landlord side (LandlordLayout): dark sidebar, same item style.
// A tenant can still book and sign another room, so finding rooms and viewings stay here.
const MENU_ITEMS = [
    { path: '/tenant/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
    { path: '/tenant/contract', label: 'Hợp đồng', icon: FileText, alsoActiveOn: ['/tenant/my-contract'] },
    { path: '/tenant/bills', label: 'Ví & Thanh toán', icon: Receipt },
    { path: '/tenant/bookings', label: 'Lịch hẹn', icon: Calendar },
    { path: '/guest/discover', label: 'Tìm phòng mới', icon: Search, alsoActiveOn: ['/guest/room'] },
    { path: '/tenant/saved', label: 'Tin đã lưu', icon: Heart },
    { path: '/tenant/roommates', label: 'Tìm bạn cùng phòng', icon: Users },
    { path: '/tenant/messages', label: 'Tin nhắn', icon: MessageSquare },
    { path: '/tenant/profile', label: 'Cá nhân', icon: User },
];

const isOn = (pathname, path) => pathname === path || pathname.startsWith(`${path}/`);

const COUNT_KEYS = {
    '/tenant/contract': 'contracts',
    '/tenant/bills': 'bills',
};

const NavList = ({ onLinkClick, unreadMessages, counts = {} }) => {
    const { pathname } = useLocation();
    const savedCount = useSelector((state) => state.savedListings?.savedIds?.length || 0);
    return (
        <nav className="flex-1 overflow-y-auto py-2 px-3 space-y-1" aria-label="Menu người thuê">
            {MENU_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = isOn(pathname, item.path) || (item.alsoActiveOn || []).some(path => isOn(pathname, path));
                const badge = item.path === '/tenant/messages' ? unreadMessages : item.path === '/tenant/saved' ? savedCount : counts[COUNT_KEYS[item.path]] || 0;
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
                        <NavBadge count={badge} />
                    </Link>
                );
            })}
        </nav>
    );
};

const SidebarHeader = ({ user, showClose, onClose }) => (
    <div className="px-5 py-6">
        <div className="flex items-center justify-between gap-2">
            <Link to="/" className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: '#2563eb' }}>
                    <Home style={{ width: 22, height: 22, color: '#ffffff' }} />
                </div>
                <div className="flex flex-col min-w-0">
                    <span className="text-[20px] font-bold leading-tight tracking-tight text-white">PropTech</span>
                    <span className="text-[11px] font-semibold leading-4 whitespace-nowrap" style={{ color: '#b4c5ff' }}>Thuê phòng thông minh</span>
                </div>
            </Link>
            <div className="flex items-center shrink-0">
                <NotificationDropdown user={user} tone="dark" placement={showClose ? 'below' : 'side'} />
                {showClose && (
                    <button onClick={onClose} aria-label="Đóng menu" className="p-1 text-white/60 hover:text-white">
                        <X style={{ width: 20, height: 20 }} />
                    </button>
                )}
            </div>
        </div>
    </div>
);

const AccountRow = ({ user }) => (
    <Link to="/tenant/profile" className="mx-4 mb-2 flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/5 transition-colors">
        <img
            src={user?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user?.full_name || 'T')}&background=2563eb&color=fff`}
            alt="" className="h-9 w-9 shrink-0 rounded-full object-cover"
        />
        <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-white">{user?.full_name}</span>
            <span className="block text-xs font-medium" style={{ color: '#b4c5ff' }}>Người thuê</span>
        </span>
    </Link>
);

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

const TenantSidebarLayout = () => {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [unreadMessages, setUnreadMessages] = useState(0);
    const counts = useSidebarCounts();
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const { user } = useSelector((state) => state.auth);

    useEffect(() => { dispatch(fetchSavedIds()); }, [dispatch]);

    const onLogout = () => {
        dispatch(logout()); dispatch(reset()); dispatch(resetSavedListings()); chatSocket.disconnect(); navigate('/');
    };

    useEffect(() => {
        const loadUnread = () => {
            chatService.listConversations()
                .then(rows => setUnreadMessages(rows.reduce((sum, row) => sum + Number(row.unread_count || 0), 0)))
                .catch(() => {});
        };
        loadUnread();
        const connection = chatSocket.connect();
        if (!connection) return undefined;
        const removeMessage = chatSocket.on('message:new', loadUnread);
        const removeUnread = chatSocket.on('conversation:unread', loadUnread);
        const removeRead = chatSocket.on('conversation:read', loadUnread);
        return () => { removeMessage?.(); removeUnread?.(); removeRead?.(); };
    }, []);

    return (
        <div className="management-shell flex min-h-screen" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            {/* Desktop sidebar */}
            <aside
                className="fixed left-0 top-0 h-full w-[260px] flex-col z-50 hidden md:flex border-r"
                style={{ backgroundColor: '#0c1a3a', borderColor: '#c3c6d7' }}
            >
                <SidebarHeader user={user} />
                <NavList unreadMessages={unreadMessages} counts={counts} />
                <AccountRow user={user} />
                <LogoutBtn onLogout={onLogout} />
            </aside>

            <div className="flex flex-1 flex-col min-h-screen min-w-0 md:ml-[260px]">
                {/* Mobile top bar */}
                <header
                    className="fixed top-0 left-0 right-0 flex h-16 items-center justify-between px-4 md:hidden z-40"
                    style={{ backgroundColor: '#0c1a3a' }}
                >
                    <Link to="/" className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: '#2563eb' }}>
                            <Home style={{ width: 18, height: 18, color: '#ffffff' }} />
                        </div>
                        <span className="text-xl font-bold text-white">PropTech</span>
                    </Link>
                    <div className="flex items-center gap-1">
                        <NotificationDropdown user={user} tone="dark" />
                        <button
                            onClick={() => setIsSidebarOpen(true)}
                            aria-label="Mở menu"
                            className="p-2 text-white/80 hover:bg-white/10 rounded-lg transition-all"
                        >
                            <Menu style={{ width: 24, height: 24 }} />
                        </button>
                    </div>
                </header>

                {/* Mobile drawer */}
                {isSidebarOpen && (
                    <div className="fixed inset-0 z-50 md:hidden">
                        <div className="absolute inset-0" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} onClick={() => setIsSidebarOpen(false)} />
                        <aside className="absolute left-0 top-0 h-full w-[260px] flex flex-col" style={{ backgroundColor: '#0c1a3a' }}>
                            <SidebarHeader user={user} showClose onClose={() => setIsSidebarOpen(false)} />
                            <NavList unreadMessages={unreadMessages} counts={counts} onLinkClick={() => setIsSidebarOpen(false)} />
                            <AccountRow user={user} />
                            <LogoutBtn onLogout={onLogout} />
                        </aside>
                    </div>
                )}

                <main className="min-w-0 flex-1 pt-16 md:pt-0">
                    <Outlet />
                </main>
            </div>
        </div>
    );
};

export default TenantSidebarLayout;
