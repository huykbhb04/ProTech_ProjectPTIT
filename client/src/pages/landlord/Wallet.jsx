import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import {
    Wallet as WalletIcon,
    Plus,
    ChevronLeft,
    ChevronRight,
    Bell,
    Megaphone,
    X,
    Loader,
    Banknote,
    QrCode,
    Copy,
    Check,
    UserRound,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import notificationService from '../../services/notificationService';
import monetizationService from '../../services/monetizationService';
import listingService from '../../services/listingService';
import { submitCheckoutForm } from '../../utils/checkoutForm';

const LIMIT = 10;

const fmt = (v) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(v || 0);

const Avatar = ({ src, size }) => (
    src ? (
        <img src={src} alt="" className="shrink-0 rounded-full border object-cover" style={{ width: size, height: size, borderColor: '#c3c6d7' }} />
    ) : (
        <span className="flex shrink-0 items-center justify-center rounded-full border" style={{ width: size, height: size, borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#2563eb' }}>
            <UserRound size={Math.round(size * 0.55)} />
        </span>
    )
);

const TopAppBar = ({ unreadCount, user }) => (
    <header
        className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between px-4 md:px-6 z-30 border-b"
        style={{ backgroundColor: '#faf8ff', borderColor: '#c3c6d7' }}
    >
        <div className="flex items-center gap-6">
            <h2 className="text-[24px] leading-8 font-semibold tracking-tight" style={{ color: '#191b23' }}>Ví &amp; Thanh toán</h2>
            <div className="hidden md:flex items-center gap-5">
                <span className="pb-1 text-[14px] font-bold border-b-2" style={{ color: '#2563eb', borderColor: '#2563eb' }}>Tất cả giao dịch</span>
                <Link to="/landlord/campaigns" className="text-[14px] font-medium transition-colors hover:text-[#2563eb]" style={{ color: '#434655' }}>Quản lý quảng cáo</Link>
            </div>
        </div>
        <div className="flex items-center gap-3">
            <Link to="/landlord/notifications" className="flex h-10 w-10 items-center justify-center rounded-lg transition-all hover:bg-[#f3f3fe] relative" title="Thông báo">
                <Bell style={{ color: '#434655', width: 22, height: 22 }} />
                {unreadCount > 0 && <span className="absolute top-2 right-2 h-2 w-2 rounded-full" style={{ backgroundColor: '#ba1a1a' }} />}
            </Link>
            <div className="h-6 w-px mx-1" style={{ backgroundColor: '#c3c6d7' }} />
            <div className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2">
                <Avatar src={user?.avatar_url} size={36} />
                <div className="hidden text-left sm:block">
                    <p className="text-[14px] font-medium leading-tight" style={{ color: '#191b23' }}>{user?.full_name || user?.fullName || 'Chủ nhà'}</p>
                    <p className="text-[12px] font-normal" style={{ color: '#434655' }}>Chủ nhà</p>
                </div>
            </div>
        </div>
    </header>
);

const StatBox = ({ label, value, borderRight }) => (
    <div className="flex flex-col items-center justify-center px-4" style={{ borderRight: borderRight ? '1px solid #c3c6d7' : 'none' }}>
        <p className="text-[20px] font-bold text-[#191b23]">{value}</p>
        <p className="mt-1 text-center text-[11.5px] text-[#737686]">{label}</p>
    </div>
);

const LISTING_STATUS_META = {
    active: { label: 'Đang hiển thị', color: '#16a34a', bg: 'rgba(22, 163, 74, 0.1)' },
    paused: { label: 'Tạm dừng', color: '#eab308', bg: 'rgba(234, 179, 8, 0.1)' },
    pending: { label: 'Chờ duyệt', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.1)' },
    closed: { label: 'Đã đóng', color: '#737686', bg: 'rgba(115, 118, 134, 0.1)' },
    hidden: { label: 'Bị ẩn', color: '#dc2626', bg: 'rgba(220, 38, 38, 0.1)' },
    locked: { label: 'Bị khóa', color: '#dc2626', bg: 'rgba(220, 38, 38, 0.1)' },
};

const parseFirstImage = (images) => {
    try {
        const arr = typeof images === 'string' ? JSON.parse(images) : images;
        return Array.isArray(arr) ? arr[0] : null;
    } catch {
        return null;
    }
};

const BuildingRow = ({ building, onClick }) => {
    const name = building.title || building.building_name || 'Không có tên';
    const address = building.building_address || 'Chưa có địa chỉ';
    const image = parseFirstImage(building.images);
    const meta = LISTING_STATUS_META[building.status] || LISTING_STATUS_META.closed;

    return (
        <button
            type="button"
            className="flex w-full items-center gap-4 border-b p-4 text-left transition-all hover:bg-[#faf8ff]"
            style={{ borderColor: '#c3c6d7' }}
            onClick={onClick}
        >
            {image ? (
                <img src={image} alt={name} className="h-[60px] w-[60px] rounded-lg object-cover" />
            ) : (
                <div className="flex h-[60px] w-[60px] items-center justify-center rounded-lg bg-[#f3f3fe]">
                    <WalletIcon className="h-6 w-6 text-[#737686]" />
                </div>
            )}
            <div className="min-w-0 flex-1">
                <h5 className="truncate text-[14px] font-semibold text-[#191b23]">{name}</h5>
                <p className="truncate text-[11.5px] text-[#737686]">{address}</p>
            </div>
            <div className="flex w-40 flex-col items-end gap-1">
                <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: meta.bg, color: meta.color }}>
                    {meta.label}
                </span>
                <span className="text-[11px] text-[#737686]">{building.views || 0} lượt xem · {building.booking_count || 0} lượt đặt</span>
            </div>
        </button>
    );
};

const TransactionRow = ({ item, onClick }) => {
    const isPositive = item.payment_type === 'wallet_topup' || item.type === 'topup' || Number(item.amount || 0) > 0;
    const title = item.listing_title || item.description || item.title || (isPositive ? 'Nạp tiền vào ví' : 'Thanh toán');

    return (
        <tr className="cursor-pointer transition-colors hover:bg-[#faf8ff]" onClick={onClick}>
            <td className="px-4 py-4">
                <p className="text-[14px] font-semibold text-[#191b23]">{title}</p>
                <p className="text-[11px] text-[#737686]">
                    {item.created_at ? new Date(item.created_at).toLocaleString('vi-VN') : ''}
                </p>
            </td>
            <td className="px-4 py-4 text-right">
                <p className="text-[14px] font-bold" style={{ color: isPositive ? '#16a34a' : '#dc2626' }}>
                    {isPositive ? '+' : '-'}{fmt(Math.abs(item.amount || 0))}
                </p>
            </td>
        </tr>
    );
};

// Màu và icon theo cổng thanh toán; tên và mô tả do admin đặt trong Cài đặt tiền tệ.
const PROVIDER_STYLE = {
    vietqr: { color: '#004ac6', soft: '#eef1ff', border: '#c3c6d7', Icon: QrCode, cta: 'Tạo mã VietQR' },
    vnpay: { color: '#0066b2', soft: '#f0f8ff', border: '#bbd6f5', Icon: Banknote, cta: 'Thanh toán qua VNPAY' },
    momo: { color: '#d82d8b', soft: '#fdf0f8', border: '#f5bbdf', Icon: Banknote, cta: 'Thanh toán qua MoMo' },
};

const TopUpModal = ({ isOpen, onClose, onSubmit, amount, setAmount, token }) => {
    const [methods, setMethods] = useState(null); // null = đang tải
    const [methodId, setMethodId] = useState(null);
    const [paying, setPaying] = useState(false);

    useEffect(() => {
        if (!isOpen) return undefined;
        let cancelled = false;
        monetizationService.getTopUpMethods(token)
            .then((rows) => {
                if (cancelled) return;
                setMethods(rows);
                setMethodId((current) => (rows.some((row) => row.method_id === current) ? current : rows[0]?.method_id ?? null));
            })
            .catch(() => { if (!cancelled) { setMethods([]); toast.error('Không tải được phương thức thanh toán'); } });
        return () => { cancelled = true; };
    }, [isOpen, token]);

    if (!isOpen) return null;

    const presets = [100000, 200000, 500000, 1000000];
    const method = methods?.find((row) => row.method_id === methodId) || null;
    const style = PROVIDER_STYLE[method?.provider] || PROVIDER_STYLE.vietqr;
    const amountNum = Number(amount);
    const canPay = Boolean(method) && Number.isFinite(amountNum) && amountNum >= 10000;

    const handlePay = async () => {
        if (!canPay) return;
        try {
            setPaying(true);
            const res = await onSubmit(method.provider);
            if (res?.checkoutUrl && res?.formFields) submitCheckoutForm(res.checkoutUrl, res.formFields);
            else if (res?.payUrl) window.location.href = res.payUrl;
        } finally {
            setPaying(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-[#0c1a3a]/60" onClick={onClose} />
            <div role="dialog" aria-modal="true" aria-label="Nạp tiền vào ví" className="relative w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-[#c3c6d7] bg-[#faf8ff] px-6 py-4">
                    <div>
                        <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#737686]">Nạp tiền vào ví</p>
                        <h3 className="text-[20px] font-bold text-[#191b23]">Chọn phương thức thanh toán</h3>
                    </div>
                    <button onClick={onClose} aria-label="Đóng" className="rounded-lg p-2 hover:bg-[#eff4ff]"><X className="h-5 w-5 text-[#515d81]" /></button>
                </div>

                {methods === null ? (
                    <div className="flex items-center justify-center py-16"><Loader className="h-6 w-6 animate-spin text-[#2563eb]" /></div>
                ) : methods.length === 0 ? (
                    <div className="px-6 py-16 text-center">
                        <p className="text-[15px] font-semibold text-[#191b23]">Hiện chưa có phương thức thanh toán nào</p>
                        <p className="mt-1 text-[13px] text-[#737686]">Quản trị viên chưa bật phương thức nào. Vui lòng quay lại sau.</p>
                    </div>
                ) : (
                    <>
                        <div className="flex gap-2 overflow-x-auto border-b border-[#c3c6d7] bg-[#faf8ff] px-6">
                            {methods.map((row) => {
                                const active = row.method_id === methodId;
                                const rowStyle = PROVIDER_STYLE[row.provider] || PROVIDER_STYLE.vietqr;
                                return (
                                    <button
                                        key={row.method_id}
                                        onClick={() => setMethodId(row.method_id)}
                                        className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-[13px] font-semibold transition-all ${active ? '' : 'border-transparent text-[#737686] hover:text-[#191b23]'}`}
                                        style={active ? { borderColor: rowStyle.color, color: rowStyle.color } : undefined}
                                    >
                                        <rowStyle.Icon className="h-4 w-4" /> {row.name}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="grid gap-6 p-6 lg:grid-cols-2">
                            <div className="space-y-5">
                                <div>
                                    <label htmlFor="topup-amount" className="mb-2 block text-xs font-semibold text-[#434655]">Số tiền (tối thiểu 10.000đ)</label>
                                    <input id="topup-amount" type="number" min="10000" step="1000" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-lg border border-[#c3c6d7] px-4 py-3 text-sm outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/20" placeholder="Nhập số tiền" />
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    {presets.map((item) => (
                                        <button key={item} type="button" onClick={() => setAmount(String(item))} className="rounded-lg border border-[#c3c6d7] px-4 py-3 text-sm font-semibold text-[#191b23] hover:border-[#2563eb] hover:bg-[#eff4ff]">{fmt(item)}</button>
                                    ))}
                                </div>
                            </div>

                            <div className="flex flex-col items-center justify-center gap-5 rounded-2xl border p-5" style={{ borderColor: style.border, backgroundColor: style.soft }}>
                                <div className="flex flex-col items-center gap-3 text-center">
                                    <div className="flex h-20 w-20 items-center justify-center rounded-2xl shadow-lg" style={{ backgroundColor: style.color }}>
                                        <style.Icon className="h-9 w-9 text-white" />
                                    </div>
                                    <p className="text-[20px] font-bold text-[#191b23]">{method.name}</p>
                                    {method.description && <p className="text-[13px] text-[#434655]">{method.description}</p>}
                                </div>
                                <div className="flex w-full items-center justify-between rounded-xl border bg-white px-4 py-2.5" style={{ borderColor: style.border }}>
                                    <span className="text-[12px] text-[#434655]">Số tiền nạp</span>
                                    <span className="text-[15px] font-bold" style={{ color: style.color }}>{fmt(amountNum || 0)}</span>
                                </div>
                                <button
                                    onClick={handlePay}
                                    disabled={paying || !canPay}
                                    className="flex w-full items-center justify-center gap-2 rounded-lg py-3.5 text-[15px] font-bold text-white transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                                    style={{ backgroundColor: style.color }}
                                >
                                    {paying ? <><Loader className="h-5 w-5 animate-spin" /> Đang chuyển hướng...</> : <><style.Icon className="h-5 w-5" /> {style.cta}</>}
                                </button>
                            </div>
                        </div>
                    </>
                )}

                <div className="flex gap-3 border-t border-[#c3c6d7] px-6 py-4">
                    <button onClick={onClose} className="flex-1 rounded-lg border border-[#c3c6d7] px-5 py-3 font-semibold text-[#434655] hover:bg-[#faf8ff]">Hủy</button>
                </div>
            </div>
        </div>
    );
};


const Wallet = () => {
    const navigate = useNavigate();
    const { token, user } = useSelector((s) => s.auth);
    const [unreadCount, setUnreadCount] = useState(0);
    const [wallet, setWallet] = useState({ balance: 0 });
    const [fullHistory, setFullHistory] = useState([]);
    const [packages, setPackages] = useState([]);
    const [services, setServices] = useState([]);
    const [loadingMeta, setLoadingMeta] = useState(true);
    const [listings, setListings] = useState([]);
    const [listingPage, setListingPage] = useState(1);
    const [listingTotal, setListingTotal] = useState(0);
    const [listingLoading, setListingLoading] = useState(false);
    const [pageHistory, setPageHistory] = useState([]);
    const [txPage, setTxPage] = useState(1);
    const [txTotal, setTxTotal] = useState(0);
    const [txLoading, setTxLoading] = useState(false);
    const [selectedTx, setSelectedTx] = useState(null);
    const [showTopUp, setShowTopUp] = useState(false);
    const [topUpAmount, setTopUpAmount] = useState('500000');

    const loadWallet = async () => {
        const w = await monetizationService.getWalletInfo(token);
        setWallet(w);
        setFullHistory(w.history || []);
        return w;
    };

    useEffect(() => {
        const load = async () => {
            try {
                const [, pkgs, svcs] = await Promise.all([
                    loadWallet(),
                    monetizationService.getPackages(token),
                    monetizationService.getPremiumServices(token),
                ]);
                setPackages(pkgs || []);
                setServices(svcs || []);
            } catch (e) {
                console.error(e);
            } finally {
                setLoadingMeta(false);
            }
        };
        load();
        notificationService.getNotifications()
            .then((list) => setUnreadCount((list || []).filter((n) => !n.is_read).length))
            .catch(() => {});
    }, [token]);

    const fetchListings = async (page) => {
        setListingLoading(true);
        try {
            const res = await listingService.getLandlordListingsPaginated({ page, limit: LIMIT });
            setListings(res.listings || []);
            setListingTotal(res.total || 0);
        } catch (e) {
            console.error(e);
        } finally {
            setListingLoading(false);
        }
    };

    const fetchTransactions = async (page) => {
        setTxLoading(true);
        try {
            const res = await monetizationService.getWalletHistoryPaginated(token, page, LIMIT);
            setPageHistory(res.history || []);
            setTxTotal(res.total || 0);
        } catch (e) {
            console.error(e);
        } finally {
            setTxLoading(false);
        }
    };

    useEffect(() => { fetchListings(listingPage); }, [listingPage]);
    useEffect(() => { fetchTransactions(txPage); }, [txPage]);

    const handleTopUp = async (method = 'vietqr') => {
        try {
            const amount = Number(topUpAmount);
            if (!Number.isFinite(amount) || amount <= 0) return null;

            return await monetizationService.topUpWallet(token, { amount, method });
        } catch (e) {
            console.error(e);
            toast.error(e.response?.data?.message || 'Không tạo được yêu cầu nạp tiền');
            return null;
        }
    };

    if (loadingMeta) {
        return (
            <div className="flex min-h-[60vh] items-center justify-center">
                <Loader className="h-6 w-6 animate-spin text-[#c3c6d7]" />
            </div>
        );
    }

    const now = new Date();
    const thisMonthHistory = fullHistory.filter((t) => {
        if (!t.created_at) return false;
        const d = new Date(t.created_at);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    });
    const monthlyExpense = thisMonthHistory.filter(t => t.payment_type !== 'wallet_topup').reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const monthlyIncome = thisMonthHistory.filter(t => t.payment_type === 'wallet_topup').reduce((sum, t) => sum + Number(t.amount || 0), 0);

    const stats = {
        txCount: thisMonthHistory.length,
        expense: fmt(monthlyExpense),
        income: fmt(monthlyIncome),
    };

    const transactionsToShow = pageHistory;

    return (
        <div className="min-h-screen bg-[#faf8ff] px-6 pb-20 pt-20 font-['Be_Vietnam_Pro',sans-serif]">
            <TopAppBar unreadCount={unreadCount} user={user} />
            <div className="mx-auto max-w-[1280px]">
                <div className="mb-6 flex items-end justify-between mt-2">
                    <div>
                        <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-wider text-[#737686]">Tài chính</p>
                        <h1 className="text-[24px] font-semibold leading-8 text-[#191b23]">Tổng quan ví</h1>
                    </div>
                </div>

                <div className="mb-8 grid grid-cols-12 gap-6">
                    <div className="col-span-12 flex min-h-[240px] flex-col justify-between rounded-xl p-8 text-white lg:col-span-7" style={{ background: 'linear-gradient(to bottom right, #004ac6, #2563eb)' }}>
                        <div className="flex items-start justify-between">
                            <div>
                                <p className="mb-1 text-[14px] font-semibold opacity-80">Số dư khả dụng</p>
                                <h3 className="text-[48px] font-bold">{fmt(wallet.balance)}</h3>
                            </div>
                            <Banknote className="h-12 w-12 opacity-40" />
                        </div>
                        <div className="mt-6 flex gap-3">
                            <button onClick={() => setShowTopUp(true)} className="flex items-center gap-2 rounded-lg bg-white px-6 py-3 text-[14px] font-semibold text-[#2563eb] transition-all hover:opacity-90">
                                <Plus className="h-4 w-4" /> Nạp tiền
                            </button>
                            <button disabled title="Tính năng rút tiền đang được phát triển" className="cursor-not-allowed rounded-lg border border-white/30 px-6 py-3 text-[14px] font-semibold text-white/60 transition-all">
                                Rút tiền (Sắp ra mắt)
                            </button>
                        </div>
                    </div>

                    <div className="col-span-12 flex items-center justify-center rounded-xl border bg-white lg:col-span-5" style={{ borderColor: '#c3c6d7', minHeight: '240px' }}>
                        <div className="grid h-full w-full grid-cols-3">
                            <StatBox label="Giao dịch tháng này" value={stats.txCount} borderRight />
                            <StatBox label="Chi tiêu tháng này" value={stats.expense} borderRight />
                            <StatBox label="Thu nhập" value={stats.income} />
                        </div>
                    </div>
                </div>

                <div className="mb-8 grid grid-cols-12 gap-6">
                    <div className="col-span-12 lg:col-span-8">
                        <div className="mb-4 flex items-center justify-between">
                            <h4 className="text-[20px] font-semibold text-[#191b23]">Quản lý Tòa nhà & Thanh toán</h4>
                            <button onClick={() => navigate('/landlord/listings')} className="text-[14px] font-semibold text-[#003b9e] hover:underline">Xem tất cả</button>
                        </div>
                        <div className="overflow-hidden rounded-xl border bg-white" style={{ borderColor: '#c3c6d7' }}>
                            {listingLoading ? (
                                <div className="p-6 text-sm text-[#737686]">Đang tải tòa nhà...</div>
                            ) : listings.length > 0 ? (
                                <>
                                    {listings.map((b, i) => <BuildingRow key={b.listing_id || i} building={b} onClick={() => navigate('/landlord/listings')} />)}
                                    {listingTotal > LIMIT && (
                                        <div className="flex items-center justify-between border-t px-4 py-3" style={{ borderColor: '#c3c6d7', backgroundColor: '#f8fafc' }}>
                                            <span className="text-[11px] text-[#737686]">Tổng {listingTotal} tòa nhà</span>
                                            <div className="flex items-center gap-2">
                                                <button onClick={() => setListingPage(p => Math.max(1, p - 1))} disabled={listingPage === 1} className="flex h-8 w-8 items-center justify-center rounded border disabled:opacity-30" style={{ borderColor: '#c3c6d7' }}>
                                                    <ChevronLeft className="h-4 w-4 text-[#737686]" />
                                                </button>
                                                <span className="min-w-8 rounded bg-[#2563eb] px-3 py-1 text-center text-[11px] font-bold text-white">{listingPage}</span>
                                                <button onClick={() => setListingPage(p => (p * LIMIT < listingTotal ? p + 1 : p))} disabled={listingPage * LIMIT >= listingTotal} className="flex h-8 w-8 items-center justify-center rounded border disabled:opacity-30" style={{ borderColor: '#c3c6d7' }}>
                                                    <ChevronRight className="h-4 w-4 text-[#737686]" />
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <div className="p-6 text-sm text-[#737686]">Chưa có dữ liệu tòa nhà.</div>
                            )}
                        </div>
                    </div>

                    <div className="col-span-12 lg:col-span-4">
                        <div className="mb-4 flex items-center justify-between">
                            <h4 className="text-[20px] font-semibold text-[#191b23]">Lịch sử giao dịch</h4>
                        </div>
                        <div className="overflow-hidden rounded-xl border bg-white" style={{ borderColor: '#c3c6d7' }}>
                            {txLoading ? (
                                <div className="p-6 text-sm text-[#737686]">Đang tải giao dịch...</div>
                            ) : (
                                <>
                                    <table className="w-full text-left">
                                        <thead>
                                            <tr className="border-b" style={{ backgroundColor: '#f3f5fc', borderColor: '#c3c6d7' }}>
                                                <th className="px-4 py-3 text-[11px] font-semibold text-[#737686]">Chi tiết</th>
                                                <th className="px-4 py-3 text-right text-[11px] font-semibold text-[#737686]">Số tiền</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y" style={{ borderColor: '#c3c6d7' }}>
                                            {transactionsToShow.length > 0 ? transactionsToShow.map(item => (
                                                <TransactionRow key={item.payment_id} item={item} onClick={() => setSelectedTx(item)} />
                                            )) : (
                                                <tr><td colSpan={2} className="p-6 text-center text-sm text-[#737686]">Chưa có giao dịch</td></tr>
                                            )}
                                        </tbody>
                                    </table>
                                    <div className="flex items-center justify-between border-t px-6 py-4" style={{ borderColor: '#c3c6d7', backgroundColor: '#f8fafc' }}>
                                        <span className="text-[11px] text-[#737686]">Tổng {txTotal} giao dịch</span>
                                        <div className="flex items-center gap-2">
                                            <button onClick={() => setTxPage(p => Math.max(1, p - 1))} disabled={txPage === 1} className="flex h-8 w-8 items-center justify-center rounded border disabled:opacity-30" style={{ borderColor: '#c3c6d7' }}>
                                                <ChevronLeft className="h-4 w-4 text-[#737686]" />
                                            </button>
                                            <span className="min-w-8 rounded bg-[#2563eb] px-3 py-1 text-center text-[11px] font-bold text-white">{txPage}</span>
                                            <button onClick={() => setTxPage(p => p + 1)} className="flex h-8 w-8 items-center justify-center rounded border" style={{ borderColor: '#c3c6d7' }}>
                                                <ChevronRight className="h-4 w-4 text-[#737686]" />
                                            </button>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <div className="mb-8">
                    <div className="mb-4 flex items-center justify-between">
                        <h4 className="text-[20px] font-semibold text-[#191b23]">Bảng giá dịch vụ</h4>
                        <button onClick={() => navigate('/landlord/campaigns')} className="flex items-center gap-1 text-[14px] font-semibold text-[#2563eb] hover:underline">
                            <Megaphone className="h-4 w-4" /> Đẩy tin / quảng cáo
                        </button>
                    </div>
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        <div className="rounded-xl border bg-white p-5" style={{ borderColor: '#c3c6d7' }}>
                            <p className="mb-3 text-[12px] font-semibold uppercase tracking-wider text-[#737686]">Gói gia hạn tin đăng</p>
                            <div className="space-y-2">
                                {packages.length > 0 ? packages.map((p) => (
                                    <div key={p.package_id} className="flex items-center justify-between rounded-lg px-3 py-2.5" style={{ backgroundColor: '#faf8ff' }}>
                                        <div>
                                            <p className="text-[14px] font-semibold text-[#191b23]">{p.name}</p>
                                            <p className="text-[11.5px] text-[#737686]">{p.description}</p>
                                        </div>
                                        <span className="text-[14px] font-bold text-[#2563eb] whitespace-nowrap">{fmt(p.price)}</span>
                                    </div>
                                )) : <p className="text-sm text-[#737686]">Chưa có gói gia hạn nào.</p>}
                            </div>
                        </div>
                        <div className="rounded-xl border bg-white p-5" style={{ borderColor: '#c3c6d7' }}>
                            <p className="mb-3 text-[12px] font-semibold uppercase tracking-wider text-[#737686]">Dịch vụ quảng cáo nổi bật</p>
                            <div className="space-y-2">
                                {services.length > 0 ? services.map((s) => (
                                    <div key={s.service_id} className="flex items-center justify-between rounded-lg px-3 py-2.5" style={{ backgroundColor: '#faf8ff' }}>
                                        <div>
                                            <p className="text-[14px] font-semibold text-[#191b23]">{s.name}</p>
                                            <p className="text-[11.5px] text-[#737686]">{s.description}</p>
                                        </div>
                                        <span className="text-[14px] font-bold text-[#2563eb] whitespace-nowrap">{fmt(s.price_per_day)}/ngày</span>
                                    </div>
                                )) : <p className="text-sm text-[#737686]">Chưa có dịch vụ quảng cáo nào.</p>}
                            </div>
                        </div>
                    </div>
                </div>

            </div>

            <button onClick={() => setShowTopUp(true)} className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#2563eb] text-white shadow-lg transition-transform hover:scale-105">
                <Plus className="h-7 w-7" />
            </button>

            <TopUpModal isOpen={showTopUp} onClose={() => setShowTopUp(false)} onSubmit={handleTopUp} amount={topUpAmount} setAmount={setTopUpAmount} token={token} />

            {selectedTx && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/50" onClick={() => setSelectedTx(null)} />
                    <div className="relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
                        <div className="mb-4 flex items-center justify-between">
                            <h3 className="text-[16px] font-bold text-[#0b1c30]">Chi tiết giao dịch</h3>
                            <button onClick={() => setSelectedTx(null)} className="rounded-lg p-1 hover:bg-[#f3f3fe]"><X className="h-5 w-5 text-[#515d81]" /></button>
                        </div>
                        <div className="space-y-2 text-sm text-[#515d81]">
                            <p><span className="font-semibold text-[#0b1c30]">Nội dung:</span> {selectedTx.listing_title || selectedTx.description || (selectedTx.payment_type === 'wallet_topup' ? 'Nạp tiền vào ví' : 'Thanh toán')}</p>
                            <p><span className="font-semibold text-[#0b1c30]">Số tiền:</span> {fmt(Math.abs(Number(selectedTx.amount || 0)))}</p>
                            <p><span className="font-semibold text-[#0b1c30]">Phương thức:</span> {selectedTx.payment_method || '—'}</p>
                            <p><span className="font-semibold text-[#0b1c30]">Mã tham chiếu:</span> {selectedTx.transaction_ref || '—'}</p>
                            <p><span className="font-semibold text-[#0b1c30]">Trạng thái:</span> {selectedTx.status || '—'}</p>
                            <p><span className="font-semibold text-[#0b1c30]">Thời gian:</span> {selectedTx.created_at ? new Date(selectedTx.created_at).toLocaleString('vi-VN') : '—'}</p>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Wallet;
