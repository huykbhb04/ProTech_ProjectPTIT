import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bot, Building2, Calendar, Check, CheckCheck, Download, File, MessageCircle, Paperclip, Search, Send, Sparkles, UserRound } from 'lucide-react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useSelector } from 'react-redux';
import { toast } from 'react-hot-toast';
import chatService from '../../services/chatService';
import chatSocket from '../../services/chatSocket';
import BookingModal from '../../components/tenant/BookingModal';
import { getRoleBasePath } from '../../utils/rolePaths';
import { setTyping, subscribePresence, subscribeTyping } from '../../services/firebaseClientService';

const aiPrompts = ['Tư vấn chọn phòng phù hợp', 'Tôi cần lưu ý gì khi ký hợp đồng?', 'So sánh giá phòng trong khu vực'];
const newClientMessageId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const formatPrice = value => Number(value || 0).toLocaleString('vi-VN');

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const isSameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const formatRelativeTime = value => {
    if (!value) return '';
    const date = new Date(value);
    const now = new Date();
    if (isSameDay(date, now)) return date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    if (isSameDay(date, yesterday)) return 'Hôm qua';
    const diffDays = Math.floor((now.setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86400000);
    if (diffDays >= 0 && diffDays < 7) return WEEKDAYS[date.getDay()];
    return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
};

const formatDateDivider = value => {
    const date = new Date(value);
    const now = new Date();
    if (isSameDay(date, now)) return 'Hôm nay';
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    if (isSameDay(date, yesterday)) return 'Hôm qua';
    return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const formatMessageTime = value => new Date(value).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

const formatLastSeenAgo = ms => {
    if (!ms) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return 'vài giây';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} phút`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} giờ`;
    return `${Math.floor(diffHour / 24)} ngày`;
};

const renderRoomLink = ({ href, children }) => {
    const match = href?.match(/^\/tenant\/room\/(\d+)/);
    if (!match) return <a href={href} className="underline" style={{ color: '#2563eb' }}>{children}</a>;
    return (
        <span className="my-2 flex flex-col gap-1.5 rounded-xl border p-3" style={{ borderColor: '#c3c6d7', backgroundColor: '#eff4ff' }}>
            <Link to={href} className="text-xs font-semibold underline underline-offset-2" style={{ color: '#2563eb' }}>Mở liên kết phòng {match[1]}</Link>
            <Link to={href} className="inline-flex w-fit rounded-lg px-3 py-1.5 text-xs font-bold text-white" style={{ backgroundColor: '#2563eb' }}>Xem chi tiết</Link>
        </span>
    );
};

const aiMarkdownComponents = {
    a: renderRoomLink,
    p: ({ children }) => <p className="mb-3 text-[15px] leading-6 last:mb-0" style={{ color: '#191b23' }}>{children}</p>,
    ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 pl-5 text-[15px] leading-6" style={{ color: '#191b23' }}>{children}</ul>,
    ol: ({ children }) => <ol className="mb-3 list-decimal space-y-1 pl-5 text-[15px] leading-6" style={{ color: '#191b23' }}>{children}</ol>,
    li: ({ children }) => <li className="pl-1">{children}</li>,
    strong: ({ children }) => <strong className="font-bold" style={{ color: '#191b23' }}>{children}</strong>,
    h1: ({ children }) => <h3 className="mb-2 mt-1 text-sm font-bold" style={{ color: '#191b23' }}>{children}</h3>,
    h2: ({ children }) => <h3 className="mb-2 mt-1 text-sm font-bold" style={{ color: '#191b23' }}>{children}</h3>,
    h3: ({ children }) => <h4 className="mb-2 mt-1 text-sm font-bold" style={{ color: '#191b23' }}>{children}</h4>,
    table: ({ children }) => <div className="my-3 overflow-x-auto rounded-xl border" style={{ borderColor: '#c3c6d7' }}><table className="min-w-full text-left text-xs">{children}</table></div>,
    th: ({ children }) => <th className="border-b px-3 py-2 font-bold" style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#434655' }}>{children}</th>,
    td: ({ children }) => <td className="border-b px-3 py-2 align-top" style={{ borderColor: '#e2e8f0', color: '#434655' }}>{children}</td>,
};

const formatFileSize = bytes => {
    const value = Number(bytes || 0);
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};

const Attachment = ({ message }) => {
    if (message.kind === 'image') {
        return (
            <a href={message.attachment_url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl" style={{ maxWidth: 240 }}>
                <img src={message.attachment_url} alt={message.attachment_name || 'Hình ảnh'} className="max-h-72 w-full object-cover" />
            </a>
        );
    }
    return (
        <a
            href={message.attachment_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-xl border px-3.5 py-2.5"
            style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff', minWidth: 220 }}
        >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: '#eff4ff', color: '#2563eb' }}>
                <File size={18} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold" style={{ color: '#191b23' }}>{message.attachment_name || 'File'}</span>
                <span className="block text-[12px]" style={{ color: '#737686' }}>{formatFileSize(message.attachment_size)}</span>
            </span>
            <Download size={16} style={{ color: '#737686' }} />
        </a>
    );
};

const Avatar = ({ src, size, className = '', online = false }) => (
    <span className="relative inline-flex shrink-0">
        {src ? (
            <img src={src} alt="" className={`shrink-0 rounded-full border object-cover ${className}`} style={{ width: size, height: size, borderColor: '#c3c6d7' }} />
        ) : (
            <span className={`flex shrink-0 items-center justify-center rounded-full border ${className}`} style={{ width: size, height: size, borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#2563eb' }}>
                <UserRound size={Math.round(size * 0.55)} />
            </span>
        )}
        {online && (
            <span className="absolute rounded-full border-2" style={{ width: Math.max(10, Math.round(size * 0.28)), height: Math.max(10, Math.round(size * 0.28)), right: -1, bottom: -1, backgroundColor: '#16a34a', borderColor: '#ffffff' }} />
        )}
    </span>
);

const SubHeader = ({ search, onSearchChange }) => (
    <div className="sticky top-0 z-30 border-b" style={{ backgroundColor: '#faf8ff', borderColor: '#e2e8f0' }}>
        <div className="mx-auto flex h-[72px] max-w-[1280px] items-center justify-between gap-6 px-4 md:px-8">
            <h1 className="text-[24px] font-semibold tracking-tight" style={{ color: '#191b23' }}>Tin nhắn</h1>
            <div className="relative hidden w-80 md:block">
                <Search style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 18, height: 18, color: '#737686' }} />
                <input
                    value={search}
                    onChange={e => onSearchChange(e.target.value)}
                    placeholder="Tìm kiếm cuộc trò chuyện..."
                    className="w-full rounded-lg border pl-9 pr-4 py-2 text-[14px] outline-none"
                    style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff', color: '#191b23' }}
                />
            </div>
        </div>
    </div>
);

const FilterTab = ({ active, label, onClick }) => (
    <button
        onClick={onClick}
        className="flex-1 rounded-full px-3 py-1 text-[12px] font-semibold transition-colors whitespace-nowrap"
        style={active ? { backgroundColor: '#2563eb', color: '#ffffff' } : { backgroundColor: '#f3f3fe', color: '#434655' }}
    >
        {label}
    </button>
);

const PropertyCard = ({ conversation }) => (
    <div className="flex items-start gap-3 max-w-xl">
        <Avatar src={conversation.other_avatar} size={32} className="mt-1" />
        <Link
            to={`/guest/room/${conversation.room_id}`}
            className="w-80 overflow-hidden rounded-[14px] border bg-white transition-colors hover:bg-[#faf8ff]"
            style={{ borderColor: '#c3c6d7' }}
        >
            <div className="relative h-36 w-full">
                {conversation.room_images?.[0] ? (
                    <img src={conversation.room_images[0]} alt="" className="h-full w-full object-cover" />
                ) : (
                    <div className="flex h-full w-full items-center justify-center" style={{ backgroundColor: '#eff4ff' }}>
                        <Building2 style={{ color: '#2563eb', width: 28, height: 28 }} />
                    </div>
                )}
                {conversation.room_status === 'available' && (
                    <span className="absolute top-2.5 left-2.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold" style={{ backgroundColor: 'rgba(255,255,255,0.9)', borderColor: '#c3c6d7', color: '#191b23' }}>
                        Còn trống
                    </span>
                )}
            </div>
            <div className="p-4">
                <p className="text-[14px] font-bold" style={{ color: '#191b23' }}>Phòng {conversation.room_number} · {conversation.building_name}</p>
                <p className="mt-0.5 text-[14px] font-semibold" style={{ color: '#2563eb' }}>{formatPrice(conversation.base_price)}đ / tháng</p>
                {conversation.room_area && <p className="mt-1 text-[14px]" style={{ color: '#434655' }}>{conversation.room_area}m²</p>}
                <div className="mt-3 flex items-center justify-between border-t pt-2.5 text-[12px] font-semibold" style={{ borderColor: 'rgba(195,198,215,0.6)', color: '#2563eb' }}>
                    <span>Xem chi tiết tin đăng</span>
                    <ArrowRight size={16} />
                </div>
            </div>
        </Link>
    </div>
);

const TenantMessages = () => {
    const user = useSelector(state => state.auth.user);
    const basePath = getRoleBasePath(user?.role);
    const navigate = useNavigate();
    const location = useLocation();
    const openAssistant = Boolean(location.state?.openAssistant);
    const requestedConversationId = location.state?.conversationId;
    const [conversations, setConversations] = useState([]);
    const [messages, setMessages] = useState([]);
    const [activeId, setActiveId] = useState(null);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [showLatest, setShowLatest] = useState(false);
    const [search, setSearch] = useState('');
    const [sidebarFilter, setSidebarFilter] = useState('all');
    const [showBooking, setShowBooking] = useState(false);
    const [presenceMap, setPresenceMap] = useState({});
    const [otherTyping, setOtherTyping] = useState(false);
    const [uploading, setUploading] = useState(false);
    const endRef = useRef(null);
    const messagesViewportRef = useRef(null);
    const loadSequence = useRef(0);
    const typingTimeoutRef = useRef(null);
    const fileInputRef = useRef(null);

    const mergeMessages = incoming => {
        const items = Array.isArray(incoming) ? incoming : [incoming];
        setMessages(previous => {
            const byKey = new Map(previous.map(item => [String(item.message_id || `client:${item.client_message_id}`), item]));
            items.filter(Boolean).forEach(item => byKey.set(String(item.message_id || `client:${item.client_message_id}`), item));
            return [...byKey.values()].sort((a, b) => Number(a.message_id || 0) - Number(b.message_id || 0));
        });
    };

    const active = useMemo(() => conversations.find(item => String(item.conversation_id) === String(activeId)), [conversations, activeId]);
    const myUserId = Number(user?.user_id || user?.userId || user?.id);

    const filteredConversations = useMemo(() => {
        const term = search.trim().toLowerCase();
        return conversations.filter(item => {
            if (item.kind === 'ai') return false;
            if (sidebarFilter === 'unread' && !(item.unread_count > 0)) return false;
            if (!term) return true;
            return (item.other_name || '').toLowerCase().includes(term)
                || (item.room_number || '').toLowerCase().includes(term)
                || (item.building_name || '').toLowerCase().includes(term);
        });
    }, [conversations, search, sidebarFilter]);

    const loadConversations = async () => {
        try {
            let rows = await chatService.listConversations();
            // Pin the AI assistant as the first conversation: make sure it exists for
            // every renter from the first visit, not only when arriving via /chat.
            if (!rows.some(item => item.kind === 'ai') && (user?.role === 'tenant' || user?.role === 'guest')) {
                await chatService.getAiConversation().catch(() => {});
                rows = await chatService.listConversations();
            }
            // Only auto-open a conversation when the caller explicitly asked for one
            // (a deep link or "Ask the assistant" shortcut). Otherwise land on the
            // conversation list — on mobile the list and the chat are separate full
            // screens, so auto-picking the first conversation would skip the list
            // entirely and strand the tenant inside a chat with no way back to it.
            if (!activeId) {
                if (requestedConversationId) setActiveId(requestedConversationId);
                else if (openAssistant) {
                    const ai = rows.find(item => item.kind === 'ai');
                    setActiveId(ai ? ai.conversation_id : rows[0]?.conversation_id);
                }
            }
            setConversations(rows);
        } catch (error) { toast.error(error.response?.data?.message || 'Không tải được hộp thư.'); }
        finally { setLoading(false); }
    };

    useEffect(() => {
        const connection = chatSocket.connect();
        if (!connection) return undefined;
        const removeMessage = chatSocket.on('message:new', message => {
            if (String(message.conversation_id) === String(activeId)) mergeMessages(message);
            loadConversations();
        });
        const removeUnread = chatSocket.on('conversation:unread', () => loadConversations());
        return () => { removeMessage?.(); removeUnread?.(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeId]);

    useEffect(() => { loadConversations(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!activeId) return;
        const sequence = ++loadSequence.current;
        chatService.listMessages(activeId).then(rows => {
            if (sequence !== loadSequence.current) return;
            mergeMessages(rows);
            chatService.markRead(activeId).catch(() => {});
            chatSocket.read({ conversationId: activeId });
        }).catch(error => {
            if (sequence === loadSequence.current) toast.error(error.response?.data?.message || 'Không tải được tin nhắn.');
        });
        navigate(`${basePath}/messages`, { replace: true });
    }, [activeId]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (activeId) chatSocket.join(activeId);
    }, [activeId]);

    const otherUserId = active?.kind !== 'ai' ? active?.other_user_id : null;
    const otherPresence = otherUserId ? presenceMap[otherUserId] || null : null;

    // One listener per visible conversation's other participant (re-subscribes only
    // when the set of ids actually changes, not on every conversation list refresh).
    const presenceUserIds = useMemo(
        () => [...new Set(conversations.filter(item => item.kind !== 'ai' && item.other_user_id).map(item => Number(item.other_user_id)))],
        [conversations]
    );
    const presenceUserIdsKey = presenceUserIds.join(',');

    useEffect(() => {
        const unsubscribers = presenceUserIds.map(uid => subscribePresence(uid, presence => {
            setPresenceMap(prev => ({ ...prev, [uid]: presence }));
        }));
        return () => {
            unsubscribers.forEach(unsub => unsub());
            setPresenceMap(prev => {
                const next = { ...prev };
                presenceUserIds.forEach(uid => delete next[uid]);
                return next;
            });
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [presenceUserIdsKey]);

    useEffect(() => {
        setOtherTyping(false);
        if (!activeId || !otherUserId) return undefined;
        return subscribeTyping(activeId, otherUserId, setOtherTyping);
    }, [activeId, otherUserId]);

    // Stop broadcasting "typing" for the conversation we just left (switch or unmount).
    useEffect(() => () => {
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        if (activeId && myUserId) setTyping(activeId, myUserId, false);
    }, [activeId, myUserId]);

    const handleInputChange = value => {
        setInput(value);
        if (!activeId || active?.kind === 'ai') return;
        setTyping(activeId, myUserId, true);
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = setTimeout(() => setTyping(activeId, myUserId, false), 2500);
    };

    useEffect(() => {
        const viewport = messagesViewportRef.current;
        if (!viewport) return;
        const onScroll = () => {
            const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
            setShowLatest(distance > 180);
        };
        viewport.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
        return () => viewport.removeEventListener('scroll', onScroll);
    }, [activeId]);

    useEffect(() => {
        if (!showLatest) endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, showLatest]);

    const scrollToLatest = () => {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
        setShowLatest(false);
    };

    const chooseConversation = conversationId => {
        setMessages([]);
        setActiveId(conversationId);
    };

    const chooseAi = async () => {
        try {
            const { conversationId } = await chatService.getAiConversation();
            setMessages([]);
            setActiveId(conversationId);
            await loadConversations();
        } catch (error) { toast.error(error.response?.data?.message || 'Không mở được trợ lý.'); }
    };

    const send = async event => {
        event?.preventDefault();
        const body = input.trim();
        if (!body || !activeId || sending) return;
        setSending(true);
        setInput('');
        if (active?.kind !== 'ai') {
            if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
            setTyping(activeId, myUserId, false);
        }
        try {
            const clientMessageId = newClientMessageId();
            if (active?.kind === 'ai') {
                const response = await chatService.sendAiMessage(body, clientMessageId);
                mergeMessages([response.message, response.assistantMessage]);
            } else if (chatSocket.get()?.connected) {
                const message = await chatSocket.send({ conversationId: activeId, body, clientMessageId });
                mergeMessages(message);
            } else {
                const created = await chatService.sendMessage(activeId, body, clientMessageId);
                mergeMessages(created);
            }
            loadConversations();
        } catch (error) { setInput(body); toast.error(error.response?.data?.message || 'Không gửi được tin nhắn.'); }
        finally { setSending(false); }
    };

    const handleFileSelect = async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || !activeId || active?.kind === 'ai' || uploading) return;
        if (file.size > 15 * 1024 * 1024) { toast.error('File tối đa 15MB.'); return; }
        setUploading(true);
        try {
            const clientMessageId = newClientMessageId();
            const message = await chatService.uploadAttachment(activeId, file, clientMessageId);
            mergeMessages(message);
            loadConversations();
        } catch (error) { toast.error(error.response?.data?.message || 'Không gửi được file.'); }
        finally { setUploading(false); }
    };

    const aiConversation = conversations.find(item => item.kind === 'ai');
    let lastDividerDay = null;

    return (
        <div className="pb-6" style={{ backgroundColor: '#faf8ff', fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            <SubHeader search={search} onSearchChange={setSearch} />

            <div
                className="mx-auto grid overflow-hidden border bg-white md:grid-cols-[320px_1fr] h-[calc(100vh-224px)] md:h-[calc(100vh-160px)]"
                style={{ borderColor: '#c3c6d7', maxWidth: '1280px', minHeight: 560 }}
            >
                <aside
                    className={`${activeId ? 'hidden md:flex' : 'flex'} flex-col border-r`}
                    style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}
                >
                    <div className="space-y-3 border-b p-4" style={{ borderColor: '#c3c6d7' }}>
                        <div className="relative">
                            <Search style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 18, height: 18, color: '#737686' }} />
                            <input
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                placeholder="Tìm kiếm cuộc trò chuyện..."
                                className="w-full rounded-lg border pl-9 pr-3 py-2 text-[14px] outline-none"
                                style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#191b23' }}
                            />
                        </div>
                        <div className="flex items-center gap-1.5">
                            <FilterTab label="Tất cả" active={sidebarFilter === 'all'} onClick={() => setSidebarFilter('all')} />
                            <FilterTab label="Chưa đọc" active={sidebarFilter === 'unread'} onClick={() => setSidebarFilter('unread')} />
                        </div>
                    </div>

                    {aiConversation && (
                        <button
                            onClick={chooseAi}
                            className="flex w-full items-start gap-3 p-4 text-left transition-colors"
                            style={String(activeId) === String(aiConversation.conversation_id)
                                ? { backgroundColor: 'rgba(219,225,255,0.3)', borderLeft: '3px solid #2563eb', borderBottom: '1px solid #c3c6d7' }
                                : { borderLeft: '3px solid transparent', borderBottom: '1px solid #c3c6d7' }}
                        >
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: '#2563eb' }}>
                                <Bot size={20} color="#ffffff" />
                            </span>
                            <span className="min-w-0 flex-1">
                                <b className="block truncate text-[14px] font-semibold" style={{ color: '#191b23' }}>Trợ lý PropTech</b>
                                <span className="mt-0.5 block truncate text-[14px]" style={{ color: '#434655' }}>Tư vấn phòng trọ, hợp đồng, giá thuê</span>
                            </span>
                        </button>
                    )}

                    <div className="flex-1 divide-y overflow-y-auto">
                        {!loading && filteredConversations.length === 0 && (
                            <p className="px-4 py-6 text-center text-[14px]" style={{ color: '#737686' }}>Không có cuộc trò chuyện nào.</p>
                        )}
                        {!loading && filteredConversations.map(item => {
                            const isActive = String(activeId) === String(item.conversation_id);
                            return (
                                <button
                                    key={item.conversation_id}
                                    onClick={() => chooseConversation(item.conversation_id)}
                                    className="flex w-full items-start gap-3 p-4 text-left transition-colors"
                                    style={isActive
                                        ? { backgroundColor: 'rgba(219,225,255,0.3)', borderLeft: '3px solid #2563eb' }
                                        : { borderLeft: '3px solid transparent' }}
                                    onMouseEnter={e => { if (!isActive) e.currentTarget.style.backgroundColor = '#f3f3fe'; }}
                                    onMouseLeave={e => { if (!isActive) e.currentTarget.style.backgroundColor = 'transparent'; }}
                                >
                                    <Avatar src={item.other_avatar} size={44} online={Boolean(presenceMap[item.other_user_id]?.online)} />
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center justify-between gap-2">
                                            <b className="truncate text-[14px] font-semibold" style={{ color: '#191b23' }}>{item.other_name || 'Người dùng PropTech'}</b>
                                            <span className="shrink-0 text-[12px]" style={{ color: '#434655' }}>{formatRelativeTime(item.last_message_at)}</span>
                                        </span>
                                        {item.room_number && (
                                            <span className="mt-0.5 block truncate text-[12px] font-medium" style={{ color: '#004ac6' }}>
                                                {item.building_name} · P.{item.room_number}
                                            </span>
                                        )}
                                        <span className="mt-1 flex items-center justify-between gap-2">
                                            <span className="truncate text-[14px]" style={{ color: '#434655' }}>{item.last_message_preview || 'Bắt đầu cuộc trò chuyện'}</span>
                                            {item.unread_count > 0 && (
                                                <span className="shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: '#2563eb', color: '#ffffff' }}>
                                                    {item.unread_count}
                                                </span>
                                            )}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </aside>

                <section className={`${activeId ? 'flex' : 'hidden md:flex'} relative flex-col overflow-hidden`} style={{ backgroundColor: '#faf8ff' }}>
                    {!activeId ? (
                        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                            <MessageCircle size={44} className="mb-3" style={{ color: '#dbe1ff' }} />
                            <h2 className="font-bold" style={{ color: '#191b23' }}>Chọn một cuộc trò chuyện</h2>
                            <p className="mt-2 max-w-sm text-sm" style={{ color: '#737686' }}>Nhắn tin với chủ trọ hoặc hỏi Trợ lý PropTech.</p>
                        </div>
                    ) : (
                        <>
                            <div className="flex shrink-0 items-center justify-between gap-4 px-6 py-4 border-b" style={{ backgroundColor: '#ffffff', borderColor: '#c3c6d7' }}>
                                <div className="flex min-w-0 items-center gap-3.5">
                                    <button
                                        onClick={() => chooseConversation(null)}
                                        aria-label="Quay lại danh sách cuộc trò chuyện"
                                        className="flex shrink-0 items-center justify-center rounded-full p-2.5 transition-colors active:scale-95 md:hidden"
                                        style={{ backgroundColor: '#f3f3fe', color: '#2563eb' }}
                                    >
                                        <ArrowLeft size={20} />
                                    </button>
                                    {active?.kind === 'ai' ? (
                                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: '#2563eb' }}>
                                            <Bot size={20} color="#ffffff" />
                                        </span>
                                    ) : (
                                        <Avatar src={active?.other_avatar} size={44} online={Boolean(otherPresence?.online)} />
                                    )}
                                    <div className="min-w-0">
                                        <h2 className="truncate text-[16px] font-bold" style={{ color: '#191b23' }}>{active?.kind === 'ai' ? 'Trợ lý PropTech' : (active?.other_name || 'Người dùng PropTech')}</h2>
                                        {active?.kind === 'ai' ? (
                                            <p className="truncate text-[14px]" style={{ color: '#737686' }}>Tư vấn riêng, lịch sử được lưu cho bạn</p>
                                        ) : otherTyping ? (
                                            <p className="truncate text-[14px] font-medium" style={{ color: '#2563eb' }}>Đang nhập...</p>
                                        ) : active?.room_number ? (
                                            <p className="truncate text-[14px]" style={{ color: '#434655' }}>
                                                Quan tâm: <span className="font-medium" style={{ color: '#191b23' }}>Phòng {active.room_number} · {active.building_name} · {formatPrice(active.base_price)}đ/tháng</span>
                                            </p>
                                        ) : otherPresence?.online ? (
                                            <p className="truncate text-[14px]" style={{ color: '#16a34a' }}>Đang hoạt động</p>
                                        ) : otherPresence?.last_seen ? (
                                            <p className="truncate text-[14px]" style={{ color: '#737686' }}>Hoạt động {formatLastSeenAgo(otherPresence.last_seen)} trước</p>
                                        ) : (
                                            <p className="truncate text-[14px]" style={{ color: '#737686' }}>Trao đổi trong PropTech</p>
                                        )}
                                    </div>
                                </div>
                                {active?.room_number && (
                                    <button
                                        onClick={() => setShowBooking(true)}
                                        aria-label="Đặt lịch xem phòng"
                                        className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-[14px] font-medium text-white transition-colors hover:bg-[#004ac6] active:scale-95 sm:px-3.5"
                                        style={{ backgroundColor: '#2563eb' }}
                                    >
                                        <Calendar size={18} /> <span className="hidden sm:inline">Đặt lịch xem phòng</span>
                                    </button>
                                )}
                            </div>
                            <div ref={messagesViewportRef} className="relative min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
                                {active?.room_number && <PropertyCard conversation={active} />}
                                {active?.kind === 'ai' && messages.length === 0 && (
                                    <div className="rounded-2xl border p-4 text-[15px]" style={{ borderColor: '#c3c6d7', backgroundColor: '#eff4ff', color: '#191b23' }}>
                                        <Sparkles size={17} className="mb-2" style={{ color: '#2563eb' }} />
                                        Hỏi tôi về tìm phòng, giá thuê, hợp đồng hoặc quy trình thuê.
                                    </div>
                                )}
                                {active?.kind === 'ai' && messages.length === 0 && (
                                    <div className="flex flex-wrap gap-2">
                                        {aiPrompts.map(prompt => (
                                            <button key={prompt} onClick={() => setInput(prompt)} className="rounded-full border px-3 py-2 text-xs font-semibold transition-colors" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff', color: '#2563eb' }}>
                                                {prompt}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {messages.map(message => {
                                    const own = Number(message.sender_id) === myUserId;
                                    const messageDate = new Date(message.created_at);
                                    const showDivider = !lastDividerDay || !isSameDay(messageDate, lastDividerDay);
                                    if (showDivider) lastDividerDay = messageDate;
                                    const read = own && active?.kind !== 'ai' && message.other_last_read_message_id && Number(message.message_id) <= Number(message.other_last_read_message_id);
                                    return (
                                        <React.Fragment key={message.message_id || `${message.created_at}-${message.body}`}>
                                            {showDivider && (
                                                <div className="flex items-center justify-center">
                                                    <span className="rounded-full px-3 py-1 text-[12px]" style={{ backgroundColor: '#f3f3fe', color: '#434655' }}>
                                                        {formatDateDivider(message.created_at)}
                                                    </span>
                                                </div>
                                            )}
                                            {own ? (
                                                <div className="flex items-end justify-end gap-3">
                                                    <div className="max-w-lg space-y-1 text-right">
                                                        {message.kind === 'image' || message.kind === 'file' ? (
                                                            <div className="inline-block text-left"><Attachment message={message} /></div>
                                                        ) : (
                                                            <div className="rounded-2xl rounded-tr-sm px-4 py-2.5 text-left text-[16px] leading-6 text-white" style={{ backgroundColor: '#2563eb' }}>
                                                                {message.body}
                                                            </div>
                                                        )}
                                                        <span className="inline-flex items-center gap-1 text-[12px]" style={{ color: '#434655' }}>
                                                            {formatMessageTime(message.created_at)}
                                                            {active?.kind !== 'ai' && (read ? <CheckCheck size={14} style={{ color: '#2563eb' }} /> : <Check size={14} />)}
                                                        </span>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="flex max-w-xl items-start gap-3">
                                                    {active?.kind === 'ai' ? (
                                                        <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: '#2563eb' }}>
                                                            <Bot size={16} color="#ffffff" />
                                                        </span>
                                                    ) : (
                                                        <Avatar src={active?.other_avatar} size={32} className="mt-1" />
                                                    )}
                                                    <div className="space-y-1">
                                                        {message.kind === 'image' || message.kind === 'file' ? (
                                                            <Attachment message={message} />
                                                        ) : (
                                                            <div className="rounded-2xl rounded-tl-sm px-4 py-2.5 text-[16px] leading-6" style={{ backgroundColor: '#f3f3fe', color: '#191b23' }}>
                                                                {active?.kind === 'ai' ? <ReactMarkdown remarkPlugins={[remarkGfm]} components={aiMarkdownComponents}>{message.body}</ReactMarkdown> : message.body}
                                                            </div>
                                                        )}
                                                        <span className="block text-[12px]" style={{ color: '#434655' }}>{formatMessageTime(message.created_at)}</span>
                                                    </div>
                                                </div>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                                {showLatest && (
                                    <button type="button" onClick={scrollToLatest} className="sticky bottom-3 left-1/2 z-10 mx-auto flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-white shadow-lg" style={{ backgroundColor: '#0c1a3a' }}>
                                        Tin mới nhất ↓
                                    </button>
                                )}
                                <div ref={endRef} />
                            </div>
                            <form onSubmit={send} className="flex shrink-0 items-center gap-2.5 border-t p-4" style={{ backgroundColor: '#ffffff', borderColor: '#c3c6d7' }}>
                                {active?.kind !== 'ai' && (
                                    <>
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            onChange={handleFileSelect}
                                            className="hidden"
                                            accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,.doc,.docx,.xls,.xlsx,.zip,.txt,.csv"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => fileInputRef.current?.click()}
                                            disabled={uploading}
                                            title="Gửi file"
                                            className="flex shrink-0 items-center justify-center rounded-lg p-2.5 transition-colors disabled:opacity-40"
                                            style={{ color: '#434655' }}
                                        >
                                            <Paperclip size={20} />
                                        </button>
                                    </>
                                )}
                                <input
                                    value={input}
                                    onChange={e => handleInputChange(e.target.value)}
                                    maxLength={4000}
                                    autoComplete="off"
                                    placeholder={uploading ? 'Đang gửi file...' : 'Nhập tin nhắn...'}
                                    className="min-w-0 flex-1 rounded-lg border px-4 py-2.5 text-[16px] outline-none focus:border-[#2563eb]"
                                    style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#191b23' }}
                                />
                                <button disabled={sending || !input.trim()} className="flex shrink-0 items-center gap-2 rounded-lg px-5 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#004ac6] active:scale-95 disabled:opacity-40" style={{ backgroundColor: '#2563eb' }}>
                                    Gửi <Send size={18} />
                                </button>
                            </form>
                        </>
                    )}
                </section>
            </div>

            {showBooking && active?.room_id && (
                <BookingModal
                    isOpen={showBooking}
                    onClose={() => setShowBooking(false)}
                    roomId={active.room_id}
                    roomNumber={active.room_number}
                    buildingName={active.building_name}
                    image={active.room_images?.[0]}
                    rentPrice={active.base_price}
                    onSuccess={() => {}}
                />
            )}
        </div>
    );
};

export default TenantMessages;
