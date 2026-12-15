import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Calendar, Heart, LogOut, User, MessageCircle } from 'lucide-react';
import { logout, reset } from '../../features/auth/authSlice';
import { fetchSavedIds, resetSavedListings } from '../../features/savedListings/savedListingsSlice';
import api from '../../services/api';
import chatService from '../../services/chatService';
import chatSocket from '../../services/chatSocket';
import { getRoleBasePath, canSaveListings } from '../../utils/rolePaths';

export default function TenantSiteNavbar({ primaryColor, areaPicker, children }) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { user } = useSelector(state => state.auth);
  const basePath = getRoleBasePath(user?.role);
  const { savedIds } = useSelector(state => state.savedListings);
  const [themeColor, setThemeColor] = useState(null);
  const [unreadMessages, setUnreadMessages] = useState(0);

  useEffect(() => {
    if (user?.role === 'tenant' || user?.role === 'guest') {
      dispatch(fetchSavedIds());
    }
  }, [dispatch, user]);

  useEffect(() => {
    if (user?.role !== 'tenant' && user?.role !== 'guest') return undefined;
    const refreshUnread = async () => {
      try {
        const conversations = await chatService.listConversations();
        setUnreadMessages(conversations.reduce((total, item) => total + Number(item.unread_count || 0), 0));
      } catch { setUnreadMessages(0); }
    };
    refreshUnread();
    chatSocket.connect();
    const removeUnread = chatSocket.on('conversation:unread', refreshUnread);
    const removeRead = chatSocket.on('conversation:read', refreshUnread);
    return () => { removeUnread?.(); removeRead?.(); };
  }, [user?.role]);
  useEffect(() => {
    if (primaryColor) return undefined;
    const controller = new AbortController();
    api.get('/listings/theme', { signal: controller.signal }).then(({ data }) => {
      setThemeColor(data?.primary_color);
    }).catch(() => {
      // Use the default color while the site theme is unavailable.
    });
    return () => controller.abort();
  }, [primaryColor]);

  // With the area button in the header, the words beside the icons wait for a wide screen.
  const wordsFrom = areaPicker ? 'hidden xl:inline' : 'hidden md:inline';
  const linkWords = areaPicker ? 'hidden xl:inline' : '';

  const handleLogout = () => {
    dispatch(logout());
    dispatch(reset());
    dispatch(resetSavedListings());
    chatSocket.disconnect();
    navigate('/');
  };

  return (
    <header
      className="sticky top-0 z-50 border-b border-[#e2e8f0] bg-white/95 backdrop-blur-xl"
      style={{ '--tenant-navbar-primary': primaryColor || themeColor || '#004ac6' }}
    >
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-2 px-4 md:px-8">
        <div className="flex min-w-0 items-center gap-2 sm:gap-6">
          <Link to="/" className="flex flex-col items-start min-w-fit group shrink-0">
            <span className={`${areaPicker ? 'text-lg sm:text-2xl' : 'text-2xl'} font-black tracking-tighter uppercase text-indigo-600`}>PropTech</span>
            <span className={`text-[10px] font-bold text-gray-500 uppercase tracking-tight -mt-1 hidden ${areaPicker ? 'xl:block' : 'md:block'}`}>Nền tảng thuê phòng thông minh</span>
          </Link>
          {areaPicker}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2 md:gap-3">
          {canSaveListings(user) && (
            <Link to={`${basePath}/saved`} aria-label="Tin đã lưu" className="hidden sm:flex items-center gap-2 rounded-[8px] border border-[#e2e8f0] px-4 py-2 text-[14px] font-medium text-[#191b23] transition-colors hover:border-[var(--tenant-navbar-primary)] hover:text-[var(--tenant-navbar-primary)]">
              <Heart size={16} className="text-[#ba1a1a]" />
              <span className={linkWords}>Tin đã lưu</span>
              {savedIds.length > 0 && <span className="ml-1 rounded-full bg-[#ba1a1a] px-2 py-0.5 text-[11px] font-bold text-white">{savedIds.length}</span>}
            </Link>
          )}
          {(!user || user.role === 'tenant' || user.role === 'guest') && (
            <>
              {(user?.role === 'tenant' || user?.role === 'guest') && <Link to={`${basePath}/messages`} aria-label="Tin nhắn" className="hidden sm:flex items-center gap-2 rounded-[8px] border border-indigo-100 bg-indigo-50 px-4 py-2 text-[14px] font-medium text-indigo-700 transition-colors hover:bg-indigo-100">
                <MessageCircle size={16} /> <span className={linkWords}>Tin nhắn</span>
                {unreadMessages > 0 && <span className="rounded-full bg-[#f4b740] px-1.5 py-0.5 text-[10px] font-black text-white">{unreadMessages > 99 ? '99+' : unreadMessages}</span>}
              </Link>}
              <Link to={`${basePath}/bookings`} aria-label="Lịch hẹn" className="hidden sm:flex items-center gap-2 rounded-[8px] border border-[#e2e8f0] px-4 py-2 text-[14px] font-medium text-[#191b23] transition-colors hover:border-[var(--tenant-navbar-primary)] hover:text-[var(--tenant-navbar-primary)]">
                <Calendar size={16} className="text-[#737686]" />
                <span className={linkWords}>Lịch hẹn</span>
              </Link>
            </>
          )}
          {user ? (
            <>
              <Link to={`/${user.role === 'landlord' || user.role === 'admin' ? user.role : basePath.slice(1)}/profile`} aria-label={user.full_name || user.fullName || 'Tài khoản'} className="flex items-center gap-2 rounded-[8px] border border-[#e2e8f0] px-3 py-2 text-[14px] font-medium text-[#191b23] hover:border-[var(--tenant-navbar-primary)] hover:text-[var(--tenant-navbar-primary)]">
                <User size={16} />
                <span className={wordsFrom}>{user.full_name || user.fullName || 'Tài khoản'}</span>
              </Link>
              <button type="button" aria-label="Đăng xuất" onClick={handleLogout} className="inline-flex items-center gap-2 rounded-[8px] bg-[#0c1a3a] px-4 py-2 text-[14px] font-medium text-white hover:opacity-90">
                <LogOut size={16} /> <span className={wordsFrom}>Đăng xuất</span>
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="whitespace-nowrap rounded-[8px] px-2 py-2 sm:px-4 text-[14px] font-medium text-[#191b23] transition-colors hover:bg-[#f3f3fe]">Đăng nhập</Link>
              <Link to="/register" className={`${areaPicker ? 'hidden sm:inline-block' : ''} whitespace-nowrap rounded-[8px] bg-[var(--tenant-navbar-primary)] px-3 py-2 sm:px-5 text-[14px] font-medium text-white shadow-sm transition-opacity hover:opacity-90`}>Đăng ký</Link>
            </>
          )}
        </div>
      </div>
      {children}
    </header>
  );
}
