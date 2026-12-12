import { useEffect, useState } from 'react';
import './ManagementTheme.css';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { logout, reset } from '../features/auth/authSlice';
import { resetSavedListings } from '../features/savedListings/savedListingsSlice';
import chatService from '../services/chatService';
import chatSocket from '../services/chatSocket';
import {
    LayoutDashboard, Bell, Building2, Home, Calendar, FileText,
    Receipt, CreditCard, Megaphone, Settings, LogOut, Menu, X, Sparkles, MessageSquare
} from 'lucide-react';

const MENU_ITEMS = [
    { path: '/landlord/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
    { path: '/landlord/notifications', label: 'Thông báo', icon: Bell },
    { path: '/landlord/properties', label: 'Tòa nhà', icon: Building2 },
    { path: '/landlord/listings', label: 'Tin đăng', icon: Home },
    { path: '/landlord/bookings', label: 'Lịch xem', icon: Calendar },
    { path: '/landlord/messages', label: 'Tin nhắn', icon: MessageSquare },
    { path: '/landlord/contracts', label: 'Hợp đồng', icon: FileText },
    { path: '/landlord/bills', label: 'Hóa đơn', icon: Receipt },
    { path: '/landlord/wallet', label: 'Thu chi', icon: CreditCard },
    { path: '/landlord/campaigns', label: 'Quảng cáo', icon: Megaphone },
    { path: '/landlord/maintenance', label: 'Bảo trì', icon: Settings },
];

const NavList = ({ onLinkClick, unreadMessages }) => {
    const location = useLocation();
    return (
        <nav className="flex-1 overflow-y-auto py-2 px-3 space-y-1">
            {MENU_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname === item.path || location.pathname.startsWith(item.path + '/');
                const badge = item.path === '/landlord/messages' ? unreadMessages : 0;
                return (
                    <Link
                        key={item.path}
                        to={item.path}
                        onClick={onLinkClick}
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
                        {badge > 0 && (
                            <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold leading-4" style={{ backgroundColor: '#2563eb', color: '#ffffff' }}>
                                {badge}
                            </span>
                        )}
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
                    <Building2 style={{ width: 22, height: 22, color: '#ffffff' }} />
                </div>
                <div className="flex flex-col">
                    <span className="text-[20px] font-bold leading-tight tracking-tight text-white">PropManage</span>
                    <span className="text-[12px] font-semibold leading-4" style={{ color: '#b4c5ff' }}>Quản lý chuyên nghiệp</span>
                </div>
            </div>
            {showClose && (
                <button onClick={onClose} className="p-1 text-white/60 hover:text-white">
                    <X style={{ width: 20, height: 20 }} />
                </button>
            )}
        </div>
    </div>
);

const LogoutBtn = ({ onLogout }) => (
    <div className="px-4 pb-2">
        <button
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-red-300 hover:bg-red-500/10 transition-all"
        >
            <LogOut style={{ width: 18, height: 18 }} />
            <span className="text-sm font-semibold">Đăng xuất</span>
        </button>
    </div>
);

const PremiumBtn = ({ onClick }) => (
    <div className="p-4">
        <button
            className="w-full text-white py-2.5 px-4 rounded-lg text-[14px] font-medium hover:bg-[#004ac6] active:scale-95 transition-all flex items-center justify-center gap-2"
            style={{ backgroundColor: '#2563eb' }}
            onClick={onClick}
        >
            <Sparkles style={{ width: 16, height: 16 }} />
            Nâng cấp Premium
        </button>
    </div>
);

const LandlordLayout = () => {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [unreadMessages, setUnreadMessages] = useState(0);
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const onLogout = () => {
        dispatch(logout()); dispatch(reset()); dispatch(resetSavedListings()); navigate('/');
    };
    const goPremium = () => navigate('/landlord/wallet');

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
        return () => { removeMessage?.(); removeUnread?.(); };
    }, []);

    return (
        <div className="management-shell flex min-h-screen" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            {/* Desktop Sidebar */}
            <aside
                className="fixed left-0 top-0 h-full w-[260px] flex flex-col z-50 hidden md:flex border-r"
                style={{ backgroundColor: '#0c1a3a', borderColor: '#c3c6d7' }}
            >
                <SidebarHeader />
                <NavList unreadMessages={unreadMessages} />
                <PremiumBtn onClick={goPremium} />
                <LogoutBtn onLogout={onLogout} />
            </aside>

            {/* Main content */}
            <div className="flex flex-1 flex-col min-h-screen md:ml-[260px]">
                {/* Mobile top bar */}
                <header
                    className="fixed top-0 left-0 right-0 flex h-16 items-center justify-between px-4 md:hidden z-40"
                    style={{ backgroundColor: '#0c1a3a' }}
                >
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: '#2563eb' }}>
                            <Building2 style={{ width: 18, height: 18, color: '#ffffff' }} />
                        </div>
                        <span className="text-xl font-bold text-white">PropManage</span>
                    </div>
                    <button
                        onClick={() => setIsSidebarOpen(true)}
                        className="p-2 text-white/80 hover:bg-white/10 rounded-lg transition-all"
                    >
                        <Menu style={{ width: 24, height: 24 }} />
                    </button>
                </header>

                {/* Mobile drawer */}
                {isSidebarOpen && (
                    <div className="fixed inset-0 z-50 md:hidden">
                        <div
                            className="absolute inset-0"
                            style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
                            onClick={() => setIsSidebarOpen(false)}
                        />
                        <aside
                            className="absolute left-0 top-0 h-full w-[260px] flex flex-col"
                            style={{ backgroundColor: '#0c1a3a' }}
                        >
                            <SidebarHeader showClose onClose={() => setIsSidebarOpen(false)} />
                            <NavList unreadMessages={unreadMessages} onLinkClick={() => setIsSidebarOpen(false)} />
                            <PremiumBtn onClick={goPremium} />
                            <LogoutBtn onLogout={onLogout} />
                        </aside>
                    </div>
                )}

                <main className="flex-1 overflow-y-auto pt-16 md:pt-0">
                    <Outlet />
                </main>
            </div>
        </div>
    );
};

export default LandlordLayout;
