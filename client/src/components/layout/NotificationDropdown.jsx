import React, { useState, useEffect, useRef } from 'react';
import { Bell, Calendar, Info, TriangleAlert, CircleCheck, ChevronRight } from 'lucide-react';
import notificationService from '../../services/notificationService';
import { Link } from 'react-router-dom';
import ResidentUpdateModal from '../landlord/ResidentUpdateModal';
import { getRoleBasePath } from '../../utils/rolePaths';
import { isFirebaseConfigured } from '../../services/firebase';
import { ensureFirebaseAuth, subscribeNotifications } from '../../services/firebaseClientService';

// tone 'dark' is for the dark sidebar; placement 'side' opens the list beside the sidebar instead of below the bell.
const NotificationDropdown = ({ user, tone = 'light', placement = 'below' }) => {
    const [notifications, setNotifications] = useState([]);
    const [isOpen, setIsOpen] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const [residentNotiId, setResidentNotiId] = useState(null);
    const dropdownRef = useRef(null);
    const userId = user?.user_id || user?.id || null;
    const dark = tone === 'dark';

    useEffect(() => {
        if (!userId) return undefined;
        let active = true;
        let unsubFirestore = null;

        // Initial REST load so existing MySQL notifications show immediately.
        fetchNotifications();

        if (isFirebaseConfigured) {
            ensureFirebaseAuth(userId).then((authed) => {
                if (!active || !authed) return;
                unsubFirestore = subscribeNotifications(userId, (fbItems) => {
                    if (!active || !fbItems.length) return;
                    setNotifications((prev) => {
                        const map = new Map();
                        prev.forEach((n) => map.set(Number(n.noti_id), n));
                        fbItems.forEach((n) => map.set(Number(n.noti_id), n));
                        const merged = [...map.values()]
                            .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
                            .slice(0, 50);
                        setUnreadCount(merged.filter((n) => !n.is_read).length);
                        return merged;
                    });
                });
            });
        }

        const interval = setInterval(fetchNotifications, 60000);
        return () => {
            active = false;
            clearInterval(interval);
            if (unsubFirestore) unsubFirestore();
        };
    }, [userId]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const fetchNotifications = async () => {
        try {
            const data = await notificationService.getNotifications();
            setNotifications(data);
            setUnreadCount(data.filter(n => !n.is_read).length);
        } catch (error) {
            console.error("Error fetching notifications:", error);
        }
    };

    const markAsRead = async (id) => {
        try {
            await notificationService.markAsRead(id);
            fetchNotifications();
        } catch (error) {
            console.error("Error marking as read:", error);
        }
    };

    const markAllAsRead = async () => {
        try {
            await notificationService.markAllAsRead();
            fetchNotifications();
        } catch (error) {
            console.error("Error marking all as read:", error);
        }
    };

    const getIcon = (type) => {
        switch (type) {
            case 'booking': return <Calendar size={16} className="text-indigo-600" />;
            case 'bill': return <Info size={16} className="text-green-600" />;
            case 'alert': return <TriangleAlert size={16} className="text-amber-600" />;
            default: return <Bell size={16} className="text-gray-600" />;
        }
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                aria-label="Thông báo"
                className={`${dark ? 'p-1.5' : 'p-2'} rounded-full transition-all relative group ${dark ? 'text-white/70 hover:bg-white/10 hover:text-white' : 'text-gray-400 hover:text-indigo-600 hover:bg-indigo-50'}`}
            >
                <Bell size={dark ? 18 : 24} className="group-hover:rotate-12 transition-transform" />
                {unreadCount > 0 && (
                    <span className={`absolute flex items-center justify-center rounded-full bg-red-500 font-black text-white shadow-sm ${dark ? 'top-0 right-0 h-4 min-w-4 px-1 text-[10px] ring-2 ring-[#0c1a3a]' : 'top-1 right-1 h-5 w-5 text-[10px] ring-4 ring-white'}`}>
                        {unreadCount}
                    </span>
                )}
            </button>

            {isOpen && (
                <div className={`absolute ${placement === 'side' ? 'left-full top-0 ml-3' : 'right-0 mt-3'} w-80 md:w-96 bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden z-[100] animate-in slide-in-from-top-2 duration-200`}>
                    <div className="p-4 border-b border-gray-50 flex justify-between items-center bg-gray-50/50">
                        <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest leading-none">Thông báo</h3>
                        <button
                            onClick={markAllAsRead}
                            className="text-[10px] font-black text-indigo-600 hover:text-indigo-800 uppercase tracking-tighter"
                        >
                            Đánh dấu tất cả đã đọc
                        </button>
                    </div>

                    <div className="max-h-[400px] overflow-y-auto">
                        {notifications.length === 0 ? (
                            <div className="p-10 text-center">
                                <Bell className="mx-auto h-12 w-12 text-gray-200 mb-2" />
                                <p className="text-sm text-gray-400 font-bold">Chưa có thông báo nào</p>
                            </div>
                        ) : (
                            notifications.map((noti) => (
                                <div
                                    key={noti.noti_id}
                                    onClick={() => {
                                        markAsRead(noti.noti_id);
                                        if (noti.type === 'resident') { setResidentNotiId(noti.noti_id); setIsOpen(false); }
                                    }}
                                    className={`p-4 border-b border-gray-50 flex gap-4 cursor-pointer transition-all hover:bg-gray-50 ${!noti.is_read ? 'bg-indigo-50/30' : ''}`}
                                >
                                    <div className="flex-shrink-0 mt-1">
                                        <div className="w-10 h-10 rounded-2xl bg-white border border-gray-100 shadow-sm flex items-center justify-center">
                                            {getIcon(noti.type)}
                                        </div>
                                    </div>
                                    <div className="flex-1 space-y-1">
                                        <p className="text-xs font-black text-gray-900 leading-tight">{noti.title}</p>
                                        <p className="text-[11px] text-gray-500 font-medium leading-relaxed">{noti.body}</p>
                                        <p className="text-[9px] text-gray-400 font-bold">{new Date(noti.created_at).toLocaleString('vi-VN')}</p>
                                    </div>
                                    {!noti.is_read && (
                                        <div className="flex-shrink-0 flex items-center">
                                            <div className="w-2 h-2 rounded-full bg-indigo-600 shadow-sm shadow-indigo-200"></div>
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>

                    <div className="p-3 border-t border-gray-50 text-center bg-gray-50/10">
                        <Link
                            to={user.role === 'landlord' ? '/landlord/notifications' : `${getRoleBasePath(user.role)}/bookings`}
                            className="text-[10px] font-black text-gray-400 hover:text-indigo-600 uppercase tracking-widest flex items-center justify-center gap-2 group/all"
                            onClick={() => setIsOpen(false)}
                        >
                            Xem tất cả hoạt động <ChevronRight size={12} className="group-hover/all:translate-x-1 transition-transform" />
                        </Link>
                    </div>
                </div>
            )}
            {residentNotiId && <ResidentUpdateModal notiId={residentNotiId} onClose={() => setResidentNotiId(null)} />}
        </div>
    );
};

export default NotificationDropdown;
