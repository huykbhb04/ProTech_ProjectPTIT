import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bot, MessageCircle, Send, Sparkles, UserRound } from 'lucide-react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useSelector } from 'react-redux';
import { toast } from 'react-hot-toast';
import chatService from '../../services/chatService';
import chatSocket from '../../services/chatSocket';


const aiPrompts = ['Tư vấn chọn phòng phù hợp', 'Tôi cần lưu ý gì khi ký hợp đồng?', 'So sánh giá phòng trong khu vực'];
const newClientMessageId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const renderRoomLink = ({ href, children }) => {
    const match = href?.match(/^\/tenant\/room\/(\d+)/);
    if (!match) return <a href={href} className="text-indigo-700 underline">{children}</a>;
    return <span className="my-2 flex flex-col gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3">
        <Link to={href} className="text-xs font-semibold text-indigo-700 underline decoration-indigo-300 underline-offset-2">Mở liên kết phòng {match[1]}</Link>
        <Link to={href} className="inline-flex w-fit rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700">Xem chi tiết</Link>
    </span>;
};

const aiMarkdownComponents = {
    a: renderRoomLink,
    p: ({ children }) => <p className="mb-3 text-[13px] leading-6 text-[#35405a] last:mb-0">{children}</p>,
    ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 pl-5 text-[13px] leading-6 text-[#35405a]">{children}</ul>,
    ol: ({ children }) => <ol className="mb-3 list-decimal space-y-1 pl-5 text-[13px] leading-6 text-[#35405a]">{children}</ol>,
    li: ({ children }) => <li className="pl-1">{children}</li>,
    strong: ({ children }) => <strong className="font-extrabold text-[#161a2b]">{children}</strong>,
    h1: ({ children }) => <h3 className="mb-2 mt-1 text-sm font-black text-[#161a2b]">{children}</h3>,
    h2: ({ children }) => <h3 className="mb-2 mt-1 text-sm font-black text-[#161a2b]">{children}</h3>,
    h3: ({ children }) => <h4 className="mb-2 mt-1 text-sm font-black text-[#161a2b]">{children}</h4>,
    table: ({ children }) => <div className="my-3 overflow-x-auto rounded-xl border border-[#e5e7f4]"><table className="min-w-full text-left text-xs">{children}</table></div>,
    th: ({ children }) => <th className="border-b border-[#e5e7f4] bg-[#f5f6ff] px-3 py-2 font-black text-[#35405a]">{children}</th>,
    td: ({ children }) => <td className="border-b border-[#eef0f7] px-3 py-2 align-top text-[#4d5870]">{children}</td>,
};

const TenantMessages = () => {
    const user = useSelector(state => state.auth.user);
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
    const endRef = useRef(null);
    const messagesViewportRef = useRef(null);
    const loadSequence = useRef(0);

    const mergeMessages = incoming => {
        const items = Array.isArray(incoming) ? incoming : [incoming];
        setMessages(previous => {
            const byKey = new Map(previous.map(item => [String(item.message_id || `client:${item.client_message_id}`), item]));
            items.filter(Boolean).forEach(item => byKey.set(String(item.message_id || `client:${item.client_message_id}`), item));
            return [...byKey.values()].sort((a, b) => Number(a.message_id || 0) - Number(b.message_id || 0));
        });
    };

    const active = useMemo(() => conversations.find(item => String(item.conversation_id) === String(activeId)), [conversations, activeId]);

    const loadConversations = async () => {
        try {
            let rows = await chatService.listConversations();
            if (!activeId) {
                if (requestedConversationId) setActiveId(requestedConversationId);
                else if (openAssistant) {
                    const ai = await chatService.getAiConversation();
                    rows = await chatService.listConversations();
                    setActiveId(ai.conversationId);
                } else if (rows[0]) setActiveId(rows[0].conversation_id);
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
    }, [activeId]);

    useEffect(() => { loadConversations(); }, []);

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
        navigate('/tenant/messages', { replace: true });
    }, [activeId]);

    useEffect(() => {
        if (activeId) chatSocket.join(activeId);
    }, [activeId]);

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

    return (
        <main className="min-h-screen bg-[#f5f6ff] px-4 py-8 md:px-8">
            <div className="mx-auto max-w-6xl">
                <div className="mb-6"><h1 className="text-2xl font-black text-[#161a2b]">Tin nhắn</h1></div>
                <div className="grid min-h-[620px] overflow-hidden rounded-[28px] border border-[#e5e7f4] bg-white shadow-[0_24px_70px_rgba(57,49,138,0.08)] md:grid-cols-[300px_1fr]">
                    <aside className={`${activeId ? 'hidden md:block' : 'block'} border-r border-[#e5e7f4] bg-[#fafaff]`}>
                        <div className="flex items-center justify-between border-b border-[#e5e7f4] p-5"><div><h2 className="font-black text-[#161a2b]">Hộp thư</h2><p className="mt-1 text-xs text-gray-500">Không chia sẻ liên hệ cá nhân</p></div><MessageCircle className="text-indigo-500" size={20} /></div>
                        <button onClick={chooseAi} className="m-3 flex w-[calc(100%-24px)] items-center gap-3 rounded-2xl border border-indigo-100 bg-indigo-50 p-3 text-left hover:bg-indigo-100"><span className="rounded-xl bg-indigo-600 p-2 text-white"><Bot size={17} /></span><span><b className="block text-sm text-indigo-900">Trợ lý PropTech</b><small className="text-xs text-indigo-600">Tư vấn phòng trọ</small></span></button>
                        <div className="space-y-1 px-3">{!loading && conversations.filter(item => item.kind === 'direct').map(item => <button key={item.conversation_id} onClick={() => chooseConversation(item.conversation_id)} className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ${String(activeId) === String(item.conversation_id) ? 'bg-white shadow-sm ring-1 ring-indigo-100' : 'hover:bg-white'}`}><span className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-indigo-600"><UserRound size={18} /></span><span className="min-w-0 flex-1"><b className="block truncate text-sm text-[#161a2b]">{item.other_name || 'Người dùng PropTech'}</b><small className="block truncate text-xs text-gray-500">{item.last_message_preview || 'Bắt đầu cuộc trò chuyện'}</small></span>{item.unread_count > 0 && <span className="rounded-full bg-[#f4b740] px-2 py-1 text-[10px] font-black text-white">{item.unread_count}</span>}</button>)}</div>
                    </aside>
                    <section className={`${activeId ? 'block' : 'hidden md:block'} relative flex min-h-[620px] max-h-[calc(100vh-170px)] min-h-0 flex-col overflow-hidden border-b border-[#e5e7f4]`}>
                        {!activeId ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center"><MessageCircle size={44} className="mb-3 text-indigo-200" /><h2 className="font-black text-[#161a2b]">Chọn một cuộc trò chuyện</h2><p className="mt-2 max-w-sm text-sm text-gray-500">Bạn có thể nhắn tin với người phù hợp hoặc hỏi trợ lý PropTech.</p></div> : <><header className="flex items-center gap-3 border-b border-[#e5e7f4] p-5"><button onClick={() => chooseConversation(null)} className="rounded-xl p-2 text-gray-500 hover:bg-[#f5f6ff] md:hidden"><ArrowLeft size={18} /></button><span className={`rounded-xl p-2 text-white ${active?.kind === 'ai' ? 'bg-indigo-600' : 'bg-[#161a2b]'}`}>{active?.kind === 'ai' ? <Bot size={18} /> : <UserRound size={18} />}</span><div><h2 className="font-black text-[#161a2b]">{active?.kind === 'ai' ? 'Trợ lý PropTech' : (active?.other_name || 'Người dùng PropTech')}</h2><p className="text-xs text-gray-500">{active?.kind === 'ai' ? 'Tư vấn riêng, lịch sử được lưu cho bạn' : 'Trao đổi trong PropTech · Không hiển thị số điện thoại/email'}</p></div></header><div ref={messagesViewportRef} className="relative min-h-0 flex-1 space-y-4 overflow-y-auto bg-[#fcfcff] p-5">{active?.kind === 'ai' && messages.length === 0 && <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-4 text-sm text-indigo-900"><Sparkles size={17} className="mb-2" />Hỏi tôi về tìm phòng, giá thuê, hợp đồng hoặc quy trình thuê.</div>}{active?.kind === 'ai' && messages.length === 0 && <div className="flex flex-wrap gap-2">{aiPrompts.map(prompt => <button key={prompt} onClick={() => setInput(prompt)} className="rounded-full border border-indigo-100 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">{prompt}</button>)}</div>}{messages.map(message => { const own = Number(message.sender_id) === Number(user?.user_id || user?.userId || user?.id); return <div key={message.message_id || `${message.created_at}-${message.body}`} className={`flex ${own ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-6 ${own ? 'rounded-br-md bg-indigo-600 text-white' : 'rounded-bl-md bg-white text-[#161a2b] shadow-sm ring-1 ring-[#e5e7f4]'}`}>{active?.kind === 'ai' ? <ReactMarkdown remarkPlugins={[remarkGfm]} components={aiMarkdownComponents}>{message.body}</ReactMarkdown> : message.body}</div></div>; })}{showLatest && <button type="button" onClick={scrollToLatest} className="sticky bottom-3 left-1/2 z-10 mx-auto flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#161a2b] px-4 py-2 text-xs font-bold text-white shadow-lg">Tin mới nhất ↓</button>}<div ref={endRef} /></div><form onSubmit={send} className="flex gap-3 border-t border-[#e5e7f4] bg-white p-4"><input value={input} onChange={e => setInput(e.target.value)} maxLength={4000} placeholder="Viết tin nhắn..." className="min-w-0 flex-1 rounded-2xl border border-[#e5e7f4] bg-[#fafaff] px-4 py-3 text-sm outline-none focus:border-indigo-400" /><button disabled={sending || !input.trim()} className="rounded-2xl bg-indigo-600 px-5 py-3 text-white disabled:opacity-40"><Send size={18} /></button></form></>}
                    </section>
                </div>
            </div>
        </main>
    );
};

export default TenantMessages;
