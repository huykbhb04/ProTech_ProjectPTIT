import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    CheckCircle2,
    AlertTriangle,
    Calendar,
    Building2,
    Zap,
    Droplets,
    Sparkles,
    Wallet,
    ChevronLeft,
    ChevronRight,
    Filter,
    CalendarDays,
    X,
    Upload,
    Copy,
    Loader2,
    FileText
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import billService from '../../services/billService';
import { Spinner } from '../../components/ui';

const FONT = { fontFamily: "'Be Vietnam Pro', sans-serif" };

const money = (n) => `${new Intl.NumberFormat('vi-VN').format(Math.round(Number(n) || 0))} đ`;

const dateVN = (d) => {
    if (!d) return '—';
    const dt = new Date(d);
    return Number.isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString('vi-VN');
};

const monthLabel = (month, year) => `Tháng ${String(month).padStart(2, '0')}/${year}`;

const STATUS_META = {
    paid: { label: 'Đã thanh toán', badge: 'bg-emerald-50 text-emerald-700' },
    pending_approval: { label: 'Chờ duyệt', badge: 'bg-blue-50 text-blue-700' },
    confirmed: { label: 'Chưa thanh toán', badge: 'bg-[#ffdad6] text-[#ba1a1a]' },
    overdue: { label: 'Quá hạn', badge: 'bg-[#ffdad6] text-[#ba1a1a]' },
    pending: { label: 'Cần chốt số', badge: 'bg-amber-50 text-amber-700' },
};

const METHOD_LABEL = {
    qr: 'VietQR',
    transfer: 'Chuyển khoản',
    cash: 'Tiền mặt',
};

const PAGE_LIMIT = 5;

const DueBadge = ({ days }) => {
    if (days === null || days === undefined) return null;
    if (days < 0) {
        return <span className="text-xs font-semibold text-[#ba1a1a] bg-[#ffdad6] px-2 py-0.5 rounded-full">Quá hạn {Math.abs(days)} ngày</span>;
    }
    if (days === 0) {
        return <span className="text-xs font-semibold text-[#ba1a1a] bg-[#ffdad6] px-2 py-0.5 rounded-full">Hôm nay</span>;
    }
    return <span className="text-xs font-semibold text-[#004ac6] bg-[#dbe1ff]/60 px-2 py-0.5 rounded-full">Còn {days} ngày</span>;
};

const AUTO_METHODS = [
    ['vietqr', 'VietQR'],
    ['vnpay', 'VNPAY'],
    ['momo', 'MoMo'],
];

const AutoPaymentPanel = ({ qrData, onPaid }) => {
    const [autoMethod, setAutoMethod] = useState('vietqr');
    const [creating, setCreating] = useState(false);
    const [intent, setIntent] = useState(null);

    const copyText = (text) => {
        navigator.clipboard?.writeText(String(text || ''))
            .then(() => toast.success('Đã sao chép!'))
            .catch(() => toast.error('Không sao chép được.'));
    };

    const startPayment = async (selectedMethod) => {
        try {
            setCreating(true);
            const res = await billService.createBillPayment({ method: selectedMethod, billIds: qrData?.billIds });
            if ((selectedMethod === 'vnpay' || selectedMethod === 'momo') && res.payUrl) {
                window.location.href = res.payUrl;
                return;
            }
            setIntent(res);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không tạo được yêu cầu thanh toán.');
        } finally {
            setCreating(false);
        }
    };

    // Auto-poll while a VietQR request is pending so the tenant does not
    // have to click a "refresh" button to see it get confirmed.
    useEffect(() => {
        if (!intent?.intentId || intent.method !== 'vietqr' || intent.status === 'credited' || intent.status === 'expired') return;
        const interval = setInterval(async () => {
            try {
                const status = await billService.getBillPaymentStatus(intent.intentId);
                setIntent((prev) => ({ ...prev, ...status }));
                if (status.status === 'credited') {
                    toast.success('Thanh toán thành công! Hóa đơn đã được xác nhận.');
                    onPaid();
                }
            } catch { /* keep polling */ }
        }, 4000);
        return () => clearInterval(interval);
    }, [intent?.intentId, intent?.method, intent?.status, onPaid]);

    return (
        <div className="space-y-4">
            <div>
                <label className="block text-sm font-semibold text-[#191b23] mb-2">Chọn phương thức tự động</label>
                <div className="grid grid-cols-3 gap-2">
                    {AUTO_METHODS.map(([val, label]) => (
                        <button
                            key={val}
                            type="button"
                            onClick={() => { setAutoMethod(val); setIntent(null); }}
                            className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                                autoMethod === val
                                    ? 'bg-[#2563eb] text-white border-[#2563eb]'
                                    : 'bg-white text-[#434655] border-[#c3c6d7] hover:bg-[#f3f3fe]'
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            {!intent ? (
                <button
                    type="button"
                    onClick={() => startPayment(autoMethod)}
                    disabled={creating || !qrData?.billIds?.length}
                    className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#2563eb] hover:bg-[#004ac6] text-white text-sm font-semibold disabled:opacity-60"
                >
                    {creating && <Loader2 size={16} className="animate-spin" />}
                    {autoMethod === 'vietqr' ? 'Tạo mã QR thanh toán' : `Thanh toán qua ${autoMethod === 'vnpay' ? 'VNPAY' : 'MoMo'}`}
                </button>
            ) : intent.method === 'vietqr' ? (
                <div className="flex flex-col items-center gap-3 p-4 rounded-xl bg-[#f3f3fe] border border-[#c3c6d7]">
                    <img src={intent.qrCodeUrl} alt="VietQR" className="w-52 h-52 object-contain bg-white rounded-lg p-2 border border-[#c3c6d7]" />
                    <div className="w-full space-y-2 text-sm">
                        {[
                            ['Ngân hàng', intent.bank?.bankName],
                            ['Số tài khoản', intent.bank?.accountNumber, true],
                            ['Chủ tài khoản', intent.bank?.accountName],
                            ['Nội dung CK', intent.transferContent, true],
                        ].map(([label, val, canCopy]) => (
                            <div key={label} className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-[#c3c6d7]">
                                <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-[#737686]">{label}</p>
                                    <p className="font-semibold text-[#191b23] truncate">{val || '—'}</p>
                                </div>
                                {canCopy && val && (
                                    <button type="button" onClick={() => copyText(val)} className="p-1.5 text-[#2563eb] hover:bg-[#f3f3fe] rounded-lg" aria-label={`Sao chép ${label}`}>
                                        <Copy size={15} />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                    {intent.status === 'credited' ? (
                        <p className="text-sm font-semibold text-emerald-600">Đã thanh toán thành công!</p>
                    ) : (
                        <p className="text-xs text-[#737686]">Hệ thống tự động kiểm tra mỗi vài giây sau khi bạn chuyển khoản — không cần làm gì thêm.</p>
                    )}
                </div>
            ) : (
                <div className="flex items-center justify-center gap-2 p-4 rounded-xl bg-[#f3f3fe] border border-[#c3c6d7] text-sm text-[#434655]">
                    <Loader2 size={16} className="animate-spin" /> Đang chuyển hướng...
                </div>
            )}
        </div>
    );
};

const PayAllModal = ({ qrData, loadingQr, onClose, onSubmitted }) => {
    const [mode, setMode] = useState('auto'); // 'auto' | 'manual'
    const [method, setMethod] = useState('qr');
    const [proofFile, setProofFile] = useState(null);
    const [note, setNote] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const copyText = (text) => {
        navigator.clipboard?.writeText(String(text || ''))
            .then(() => toast.success('Đã sao chép!'))
            .catch(() => toast.error('Không sao chép được.'));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!proofFile) {
            toast.error('Vui lòng tải lên ảnh bằng chứng thanh toán.');
            return;
        }
        try {
            setSubmitting(true);
            const formData = new FormData();
            formData.append('proof', proofFile);
            formData.append('payment_method', method);
            if (note.trim()) formData.append('payment_note', note.trim());
            if (qrData?.billIds?.length) formData.append('bill_ids', JSON.stringify(qrData.billIds));
            const res = await billService.payAllTenantBills(formData);
            toast.success(res.message || 'Đã gửi bằng chứng thanh toán.');
            onSubmitted();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Gửi thanh toán thất bại.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden" style={FONT}>
                <div className="flex items-center justify-between px-6 py-4 border-b border-[#c3c6d7]">
                    <div>
                        <h3 className="text-lg font-bold text-[#191b23]">Thanh toán hóa đơn</h3>
                        {qrData && (
                            <p className="text-xs text-[#434655] mt-0.5">
                                {qrData.billCount} hóa đơn • Tổng cộng <span className="font-semibold text-[#004ac6]">{money(qrData.totalAmount)}</span>
                            </p>
                        )}
                    </div>
                    <button onClick={onClose} className="p-2 rounded-lg hover:bg-[#f3f3fe]" aria-label="Đóng">
                        <X size={18} />
                    </button>
                </div>

                {!loadingQr && qrData && (
                    <div className="flex gap-2 px-6 pt-4">
                        <button
                            type="button"
                            onClick={() => setMode('auto')}
                            className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-colors ${mode === 'auto' ? 'bg-[#2563eb] text-white' : 'bg-[#f3f3fe] text-[#434655]'}`}
                        >
                            Thanh toán tự động
                        </button>
                        <button
                            type="button"
                            onClick={() => setMode('manual')}
                            className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-colors ${mode === 'manual' ? 'bg-[#2563eb] text-white' : 'bg-[#f3f3fe] text-[#434655]'}`}
                        >
                            Chuyển khoản thủ công
                        </button>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5">
                    {loadingQr ? (
                        <div className="flex items-center justify-center py-10"><Spinner size="md" /></div>
                    ) : !qrData ? (
                        <p className="text-sm text-[#ba1a1a] text-center py-6">Không tải được thông tin thanh toán.</p>
                    ) : mode === 'auto' ? (
                        <AutoPaymentPanel qrData={qrData} onPaid={onSubmitted} />
                    ) : (
                        <>
                            {qrData.qrUrl ? (
                                <div className="flex flex-col items-center gap-3 p-4 rounded-xl bg-[#f3f3fe] border border-[#c3c6d7]">
                                    <img src={qrData.qrUrl} alt="VietQR" className="w-52 h-52 object-contain bg-white rounded-lg p-2 border border-[#c3c6d7]" />
                                    <div className="w-full space-y-2 text-sm">
                                        {[
                                            ['Ngân hàng', qrData.bankInfo?.bank],
                                            ['Số tài khoản', qrData.bankInfo?.accountNumber, true],
                                            ['Chủ tài khoản', qrData.bankInfo?.accountName],
                                            ['Nội dung CK', qrData.description, true],
                                        ].map(([label, val, canCopy]) => (
                                            <div key={label} className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-[#c3c6d7]">
                                                <div className="min-w-0">
                                                    <p className="text-[11px] font-semibold text-[#737686]">{label}</p>
                                                    <p className="font-semibold text-[#191b23] truncate">{val || '—'}</p>
                                                </div>
                                                {canCopy && val && (
                                                    <button type="button" onClick={() => copyText(val)} className="p-1.5 text-[#2563eb] hover:bg-[#f3f3fe] rounded-lg" aria-label={`Sao chép ${label}`}>
                                                        <Copy size={15} />
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-800">
                                    Chủ nhà chưa cấu hình số tài khoản ngân hàng. Bạn vẫn có thể chuyển khoản trực tiếp và tải lên ảnh biên lai bên dưới.
                                </div>
                            )}

                            <div>
                                <label className="block text-sm font-semibold text-[#191b23] mb-2">Phương thức thanh toán</label>
                                <div className="grid grid-cols-3 gap-2">
                                    {[['qr', 'VietQR'], ['transfer', 'Chuyển khoản'], ['cash', 'Tiền mặt']].map(([val, label]) => (
                                        <button
                                            key={val}
                                            type="button"
                                            onClick={() => setMethod(val)}
                                            className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                                                method === val
                                                    ? 'bg-[#2563eb] text-white border-[#2563eb]'
                                                    : 'bg-white text-[#434655] border-[#c3c6d7] hover:bg-[#f3f3fe]'
                                            }`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="block text-sm font-semibold text-[#191b23] mb-2">Ảnh bằng chứng thanh toán</label>
                                <label className="flex flex-col items-center justify-center gap-2 p-4 border-2 border-dashed border-[#c3c6d7] rounded-xl cursor-pointer hover:border-[#2563eb] hover:bg-[#f3f3fe]/50 transition-colors">
                                    <Upload size={20} className="text-[#2563eb]" />
                                    <span className="text-sm text-[#434655] font-medium">
                                        {proofFile ? proofFile.name : 'Chọn ảnh biên lai chuyển khoản'}
                                    </span>
                                    <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                                    />
                                </label>
                            </div>

                            <div>
                                <label className="block text-sm font-semibold text-[#191b23] mb-1.5">Ghi chú (tùy chọn)</label>
                                <input
                                    type="text"
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    placeholder="Ví dụ: Đã chuyển khoản lúc 18:30"
                                    className="w-full px-3 py-2 border border-[#c3c6d7] rounded-lg text-sm focus:ring-2 focus:ring-[#004ac6]/20 focus:border-[#004ac6] outline-none"
                                />
                            </div>
                        </>
                    )}

                    <div className="flex items-center justify-end gap-3 pt-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2.5 rounded-lg border border-[#c3c6d7] text-sm font-medium text-[#434655] hover:bg-[#f3f3fe]"
                        >
                            {mode === 'auto' ? 'Đóng' : 'Hủy'}
                        </button>
                        {mode === 'manual' && qrData && (
                            <button
                                type="submit"
                                disabled={submitting}
                                className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2563eb] hover:bg-[#004ac6] text-white text-sm font-semibold disabled:opacity-60"
                            >
                                {submitting && <Loader2 size={16} className="animate-spin" />}
                                Gửi xác nhận thanh toán
                            </button>
                        )}
                    </div>
                </form>
            </div>
        </div>
    );
};

const TenantBills = () => {
    const navigate = useNavigate();

    const [summary, setSummary] = useState(null);
    const [loadingSummary, setLoadingSummary] = useState(true);

    const [history, setHistory] = useState({ items: [], pagination: { page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 } });
    const [loadingHistory, setLoadingHistory] = useState(true);

    const [yearFilter, setYearFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [page, setPage] = useState(1);

    const [payModalOpen, setPayModalOpen] = useState(false);
    const [qrData, setQrData] = useState(null);
    const [loadingQr, setLoadingQr] = useState(false);

    const loadSummary = useCallback(() => {
        setLoadingSummary(true);
        billService.getTenantSummary()
            .then((data) => setSummary(data))
            .catch(() => toast.error('Không tải được tổng quan thanh toán.'))
            .finally(() => setLoadingSummary(false));
    }, []);

    const loadHistory = useCallback((targetPage, targetYear, targetStatus) => {
        setLoadingHistory(true);
        billService.getTenantHistory({
            page: targetPage,
            limit: PAGE_LIMIT,
            year: targetYear,
            status: targetStatus,
        })
            .then((data) => setHistory(data))
            .catch(() => toast.error('Không tải được lịch sử thanh toán.'))
            .finally(() => setLoadingHistory(false));
    }, []);

    useEffect(() => {
        loadSummary();
    }, [loadSummary]);

    useEffect(() => {
        loadHistory(page, yearFilter, statusFilter);
    }, [page, yearFilter, statusFilter, loadHistory]);

    const openPayAll = async () => {
        setPayModalOpen(true);
        setLoadingQr(true);
        setQrData(null);
        try {
            const data = await billService.getPayAllQR();
            setQrData(data);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không tải được thông tin thanh toán.');
            setPayModalOpen(false);
        } finally {
            setLoadingQr(false);
        }
    };

    const handlePaySubmitted = () => {
        setPayModalOpen(false);
        loadSummary();
        loadHistory(1, yearFilter, statusFilter);
        setPage(1);
    };

    const currentBill = summary?.currentBill || null;
    const currentMeta = currentBill ? (STATUS_META[currentBill.status] || { label: currentBill.status, badge: 'bg-gray-100 text-gray-600' }) : null;
    const canPayAll = (summary?.payableCount || 0) > 0;
    const payableAmount = canPayAll ? summary.payableTotal : (currentBill?.total_amount || 0);

    const { total, totalPages } = history.pagination;
    const startIdx = total === 0 ? 0 : (history.pagination.page - 1) * history.pagination.limit + 1;
    const endIdx = Math.min(history.pagination.page * history.pagination.limit, total);

    const pageNumbers = [];
    for (let i = 1; i <= totalPages; i += 1) pageNumbers.push(i);

    return (
        <div className="min-h-screen bg-[#faf8ff] p-5 md:p-8" style={FONT}>
            <div className="max-w-[1280px] mx-auto space-y-5">
                {/* Header */}
                <header>
                    <h2 className="text-[30px] leading-[38px] font-semibold tracking-[-0.01em] text-[#191b23]">Ví &amp; Thanh toán</h2>
                    <p className="text-base text-[#434655] mt-1">Quản lý hóa đơn hàng tháng, dư nợ và lịch sử thanh toán của bạn.</p>
                </header>

                {/* 3 KPI Cards */}
                {loadingSummary ? (
                    <div className="flex items-center justify-center py-12"><Spinner size="md" /></div>
                ) : (
                    <>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {/* Tổng tiền đã trả */}
                            <div className="bg-white border border-[#c3c6d7] rounded-xl flex items-center gap-5 shadow-sm p-4">
                                <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
                                    <CheckCircle2 size={24} />
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-[#434655]">Tổng tiền đã trả</p>
                                    <p className="text-2xl font-semibold text-[#191b23] mt-0.5">{money(summary?.totalPaid)}</p>
                                </div>
                            </div>

                            {/* Dư nợ hiện tại */}
                            <div className="bg-white border border-[#c3c6d7] rounded-xl flex items-center gap-5 shadow-sm p-4">
                                <div className="w-12 h-12 rounded-full bg-[#ffdad6] flex items-center justify-center text-[#ba1a1a] shrink-0">
                                    <AlertTriangle size={24} />
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-[#ba1a1a]">Dư nợ hiện tại</p>
                                    <p className="text-2xl font-semibold text-[#191b23] mt-0.5">{money(summary?.currentDebt)}</p>
                                </div>
                            </div>

                            {/* Ngày đến hạn */}
                            <div className="bg-white border border-[#c3c6d7] rounded-xl flex items-center gap-5 shadow-sm p-4">
                                <div className="w-12 h-12 rounded-full bg-[#dbe1ff] flex items-center justify-center text-[#004ac6] shrink-0">
                                    <Calendar size={22} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold text-[#434655]">Ngày đến hạn</p>
                                    <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                                        <p className="text-2xl font-semibold text-[#191b23]">
                                            {summary?.nextDueDate ? dateVN(summary.nextDueDate) : '—'}
                                        </p>
                                        <DueBadge days={summary?.daysUntilDue} />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Hóa đơn cần thanh toán kỳ này */}
                        {currentBill ? (
                            <section className="bg-white border border-[#c3c6d7] rounded-xl overflow-hidden shadow-sm">
                                <div className="border-b border-[#c3c6d7] flex flex-wrap items-center justify-between gap-4 bg-[#f3f3fe]/50 px-5 py-3.5">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-3">
                                            <h3 className="text-2xl font-semibold text-[#191b23]">
                                                Hóa đơn {monthLabel(currentBill.month, currentBill.year).toLowerCase()}
                                            </h3>
                                            <span className={`px-3 py-1 rounded-full text-xs font-bold ${currentMeta.badge}`}>
                                                {currentMeta.label}
                                            </span>
                                        </div>
                                        <p className="text-sm text-[#434655] mt-1">
                                            Mã: <span className="font-medium text-[#191b23]">{currentBill.bill_code}</span>
                                            {' • '}
                                            Hạn thanh toán: <span className="font-medium text-[#191b23]">{dateVN(currentBill.due_date)}</span>
                                            {summary.unpaidCount > 1 && (
                                                <> • <span className="font-medium text-[#ba1a1a]">Tổng {summary.unpaidCount} hóa đơn chưa trả</span></>
                                            )}
                                        </p>
                                    </div>
                                </div>

                                {/* Line items */}
                                <div className="divide-y divide-[#c3c6d7]">
                                    <div className="px-6 py-2.5 flex items-center justify-between hover:bg-[#faf8ff] transition-colors">
                                        <div className="flex items-center gap-3">
                                            <Building2 size={20} className="text-[#737686] shrink-0" />
                                            <div>
                                                <p className="text-base font-medium text-[#191b23]">Tiền phòng</p>
                                                <p className="text-sm text-[#434655]">Phòng {currentBill.room_number} - {currentBill.building_name}</p>
                                            </div>
                                        </div>
                                        <p className="text-base font-semibold text-[#191b23]">{money(currentBill.rent_price)}</p>
                                    </div>

                                    <div className="px-6 py-2.5 flex items-center justify-between hover:bg-[#faf8ff] transition-colors">
                                        <div className="flex items-center gap-3">
                                            <Zap size={20} className="text-[#737686] shrink-0" />
                                            <div>
                                                <p className="text-base font-medium text-[#191b23]">Tiền điện</p>
                                                <p className="text-sm text-[#434655]">
                                                    {currentBill.electricity_consumption != null
                                                        ? `${currentBill.electricity_consumption} kWh${currentBill.electricity_unit_price ? ` • ${money(currentBill.electricity_unit_price)}/kWh` : ''}`
                                                        : `Chỉ số cũ: ${currentBill.old_electric ?? 0} kWh (chưa chốt số mới)`}
                                                </p>
                                            </div>
                                        </div>
                                        <p className="text-base font-semibold text-[#191b23]">{money(currentBill.electric_cost)}</p>
                                    </div>

                                    <div className="px-6 py-2.5 flex items-center justify-between hover:bg-[#faf8ff] transition-colors">
                                        <div className="flex items-center gap-3">
                                            <Droplets size={20} className="text-[#737686] shrink-0" />
                                            <div>
                                                <p className="text-base font-medium text-[#191b23]">Tiền nước</p>
                                                <p className="text-sm text-[#434655]">
                                                    {currentBill.water_consumption != null
                                                        ? `${currentBill.water_consumption} m³${currentBill.water_unit_price ? ` • ${money(currentBill.water_unit_price)}/m³` : ''}`
                                                        : `Chỉ số cũ: ${currentBill.old_water ?? 0} m³ (chưa chốt số mới)`}
                                                </p>
                                            </div>
                                        </div>
                                        <p className="text-base font-semibold text-[#191b23]">{money(currentBill.water_cost)}</p>
                                    </div>

                                    <div className="px-6 py-2.5 flex items-center justify-between hover:bg-[#faf8ff] transition-colors">
                                        <div className="flex items-center gap-3">
                                            <Sparkles size={20} className="text-[#737686] shrink-0" />
                                            <div>
                                                <p className="text-base font-medium text-[#191b23]">Phí dịch vụ</p>
                                                <p className="text-sm text-[#434655]">{currentBill.service_fees_label}</p>
                                            </div>
                                        </div>
                                        <p className="text-base font-semibold text-[#191b23]">{money(currentBill.service_price)}</p>
                                    </div>
                                </div>

                                {/* Footer total & CTA */}
                                <div className="bg-[#f3f3fe] border-t border-[#c3c6d7] flex flex-wrap items-center justify-between gap-4 px-5 py-3.5">
                                    <div>
                                        <p className="text-sm text-[#434655]">
                                            {canPayAll && summary.payableCount > 1
                                                ? `Tổng cộng phải trả (${summary.payableCount} hóa đơn)`
                                                : 'Tổng cộng phải trả'}
                                        </p>
                                        <p className="text-2xl font-bold text-[#004ac6]">{money(payableAmount)}</p>
                                    </div>

                                    {canPayAll ? (
                                        <button
                                            onClick={openPayAll}
                                            className="bg-[#2563eb] hover:bg-[#004ac6] text-white px-6 py-3.5 rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow-md flex items-center gap-2"
                                        >
                                            <Wallet size={18} />
                                            Thanh toán tất cả ({money(summary.payableTotal)})
                                        </button>
                                    ) : currentBill.status === 'pending' ? (
                                        <button
                                            onClick={() => navigate(`/tenant/bills/${currentBill.bill_id}`)}
                                            className="bg-[#2563eb] hover:bg-[#004ac6] text-white px-6 py-3.5 rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow-md flex items-center gap-2"
                                        >
                                            <Zap size={18} />
                                            Chốt số điện nước
                                        </button>
                                    ) : (
                                        <span className="px-4 py-2.5 rounded-lg bg-blue-50 text-blue-700 text-sm font-semibold">
                                            Đang chờ chủ nhà xác nhận thanh toán
                                        </span>
                                    )}
                                </div>
                            </section>
                        ) : (
                            <section className="bg-white border border-[#c3c6d7] rounded-xl p-8 text-center shadow-sm">
                                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
                                    <CheckCircle2 size={24} />
                                </div>
                                <h3 className="text-lg font-semibold text-[#191b23]">Bạn không có hóa đơn nào cần thanh toán</h3>
                                <p className="text-sm text-[#434655] mt-1">Tất cả hóa đơn đã được thanh toán đầy đủ.</p>
                            </section>
                        )}
                    </>
                )}

                {/* Lịch sử thanh toán */}
                <section className="bg-white border border-[#c3c6d7] rounded-xl overflow-hidden shadow-sm">
                    <div className="border-b border-[#c3c6d7] flex flex-wrap items-center justify-between gap-4 px-5 py-3.5">
                        <h3 className="text-2xl font-semibold text-[#191b23]">Lịch sử thanh toán</h3>
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="relative">
                                <CalendarDays size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737686] pointer-events-none" />
                                <select
                                    value={yearFilter}
                                    onChange={(e) => { setYearFilter(e.target.value); setPage(1); }}
                                    className="pl-9 pr-8 py-2 border border-[#c3c6d7] rounded-lg bg-[#faf8ff] text-sm font-medium text-[#191b23] focus:ring-2 focus:ring-[#004ac6]/20 focus:border-[#004ac6] outline-none"
                                >
                                    <option value="all">Tất cả năm</option>
                                    {(summary?.availableYears || []).map((y) => (
                                        <option key={y} value={String(y)}>Năm {y}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="relative">
                                <Filter size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737686] pointer-events-none" />
                                <select
                                    value={statusFilter}
                                    onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                                    className="pl-9 pr-8 py-2 border border-[#c3c6d7] rounded-lg bg-[#faf8ff] text-sm font-medium text-[#191b23] focus:ring-2 focus:ring-[#004ac6]/20 focus:border-[#004ac6] outline-none"
                                >
                                    <option value="all">Trạng thái: Tất cả</option>
                                    <option value="paid">Đã thanh toán</option>
                                    <option value="pending_approval">Chờ duyệt</option>
                                    <option value="confirmed">Chưa thanh toán</option>
                                    <option value="overdue">Quá hạn</option>
                                    <option value="pending">Cần chốt số</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead className="bg-[#f3f3fe] border-b border-[#c3c6d7]">
                                <tr>
                                    <th className="px-6 py-2.5 text-xs font-semibold text-[#434655] uppercase tracking-wider">Kỳ hóa đơn</th>
                                    <th className="px-6 py-2.5 text-xs font-semibold text-[#434655] uppercase tracking-wider">Mã giao dịch</th>
                                    <th className="px-6 py-2.5 text-xs font-semibold text-[#434655] uppercase tracking-wider">Ngày thanh toán</th>
                                    <th className="px-6 py-2.5 text-xs font-semibold text-[#434655] uppercase tracking-wider">Phương thức</th>
                                    <th className="px-6 py-2.5 text-xs font-semibold text-[#434655] uppercase tracking-wider">Tổng tiền</th>
                                    <th className="px-6 py-2.5 text-xs font-semibold text-[#434655] uppercase tracking-wider text-center">Trạng thái</th>
                                    <th className="px-6 py-2.5 text-xs font-semibold text-[#434655] uppercase tracking-wider text-right">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#c3c6d7]">
                                {loadingHistory ? (
                                    <tr>
                                        <td colSpan={7} className="px-6 py-10 text-center">
                                            <Loader2 size={20} className="animate-spin text-[#737686] mx-auto" />
                                        </td>
                                    </tr>
                                ) : history.items.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="px-6 py-12 text-center text-[#737686]">
                                            <FileText size={28} className="mx-auto mb-2 opacity-40" />
                                            <p className="text-sm font-medium">Không có giao dịch nào phù hợp.</p>
                                        </td>
                                    </tr>
                                ) : (
                                    history.items.map((item) => {
                                        const st = STATUS_META[item.status] || { label: item.status, badge: 'bg-gray-100 text-gray-600' };
                                        return (
                                            <tr key={item.bill_id} className="hover:bg-[#faf8ff] transition-colors">
                                                <td className="px-6 py-2.5 text-sm font-medium text-[#191b23] whitespace-nowrap">
                                                    {monthLabel(item.month, item.year)}
                                                </td>
                                                <td className="px-6 py-2.5 text-sm text-[#434655] font-mono whitespace-nowrap">
                                                    {item.transaction_code}
                                                </td>
                                                <td className="px-6 py-2.5 text-sm text-[#434655] whitespace-nowrap">
                                                    {item.paid_at ? dateVN(item.paid_at) : '—'}
                                                </td>
                                                <td className="px-6 py-2.5 text-sm text-[#191b23] whitespace-nowrap">
                                                    {METHOD_LABEL[item.payment_method] || '—'}
                                                </td>
                                                <td className="px-6 py-2.5 text-sm font-semibold text-[#191b23] whitespace-nowrap">
                                                    {money(item.total_amount)}
                                                </td>
                                                <td className="px-6 py-2.5 text-center whitespace-nowrap">
                                                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${st.badge}`}>
                                                        {st.label}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-2.5 text-right whitespace-nowrap">
                                                    <button
                                                        onClick={() => navigate(`/tenant/bills/${item.bill_id}`)}
                                                        className="text-[#004ac6] hover:bg-[#004ac6]/5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
                                                    >
                                                        Xem chi tiết
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pagination */}
                    <div className="px-5 py-3 border-t border-[#c3c6d7] bg-[#f3f3fe]/50 flex flex-wrap items-center justify-between gap-4">
                        <p className="text-sm text-[#434655]">
                            Hiển thị <span className="font-medium text-[#191b23]">{startIdx}–{endIdx}</span> trên <span className="font-medium text-[#191b23]">{total}</span> giao dịch
                        </p>
                        <div className="flex items-center gap-1.5">
                            <button
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                disabled={page <= 1}
                                aria-label="Trang trước"
                                className="w-8 h-8 flex items-center justify-center rounded-lg border border-[#c3c6d7] bg-white text-[#434655] hover:bg-[#faf8ff] disabled:opacity-40 transition-colors"
                            >
                                <ChevronLeft size={16} />
                            </button>
                            {pageNumbers.map((n) => (
                                <button
                                    key={n}
                                    onClick={() => setPage(n)}
                                    className={`w-8 h-8 flex items-center justify-center rounded-lg text-xs font-semibold transition-colors ${
                                        n === page
                                            ? 'bg-[#2563eb] text-white'
                                            : 'border border-[#c3c6d7] bg-white text-[#191b23] hover:bg-[#faf8ff]'
                                    }`}
                                >
                                    {n}
                                </button>
                            ))}
                            <button
                                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                disabled={page >= totalPages}
                                aria-label="Trang sau"
                                className="w-8 h-8 flex items-center justify-center rounded-lg border border-[#c3c6d7] bg-white text-[#434655] hover:bg-[#faf8ff] disabled:opacity-40 transition-colors"
                            >
                                <ChevronRight size={16} />
                            </button>
                        </div>
                    </div>
                </section>
            </div>

            {payModalOpen && (
                <PayAllModal
                    qrData={qrData}
                    loadingQr={loadingQr}
                    onClose={() => setPayModalOpen(false)}
                    onSubmitted={handlePaySubmitted}
                />
            )}
        </div>
    );
};

export default TenantBills;
