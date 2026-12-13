import React, { useState } from 'react';
import { Copy, Loader2, Upload, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import billService from '../../services/billService';
import { Spinner } from '../ui';
import { submitCheckoutForm } from '../../utils/checkoutForm';
import { money } from '../../utils/billFormat';

const FONT = { fontFamily: "'Be Vietnam Pro', sans-serif" };

const AUTO_METHODS = [
    ['vietqr', 'VietQR'],
    ['vnpay', 'VNPAY'],
    ['momo', 'MoMo'],
];

const AUTO_METHOD_LABEL = { vietqr: 'VietQR (SePay)', vnpay: 'VNPAY', momo: 'MoMo' };

const AutoPaymentPanel = ({ qrData }) => {
    const [autoMethod, setAutoMethod] = useState('vietqr');
    const [creating, setCreating] = useState(false);

    // All 3 methods now redirect to a hosted checkout page (VietQR via SePay,
    // VNPAY/MoMo via their own gateway) — payment is confirmed server-side
    // when the tenant lands back on /payment/vnpay-return after paying.
    const startPayment = async () => {
        try {
            setCreating(true);
            const res = await billService.createBillPayment({ method: autoMethod, billIds: qrData?.billIds });
            if (res.checkoutUrl && res.formFields) {
                submitCheckoutForm(res.checkoutUrl, res.formFields);
            } else if (res.payUrl) {
                window.location.href = res.payUrl;
            } else {
                toast.error('Không tạo được yêu cầu thanh toán.');
            }
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không tạo được yêu cầu thanh toán.');
        } finally {
            setCreating(false);
        }
    };

    return (
        <div className="space-y-4">
            <div>
                <label className="block text-sm font-semibold text-[#191b23] mb-2">Chọn phương thức tự động</label>
                <div className="grid grid-cols-3 gap-2">
                    {AUTO_METHODS.map(([val, label]) => (
                        <button
                            key={val}
                            type="button"
                            onClick={() => setAutoMethod(val)}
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

            <button
                type="button"
                onClick={startPayment}
                disabled={creating || !qrData?.billIds?.length}
                className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#2563eb] hover:bg-[#004ac6] text-white text-sm font-semibold disabled:opacity-60"
            >
                {creating && <Loader2 size={16} className="animate-spin" />}
                {creating ? 'Đang chuyển hướng...' : `Thanh toán qua ${AUTO_METHOD_LABEL[autoMethod]}`}
            </button>
            <p className="text-xs text-[#737686] text-center">Bạn sẽ được chuyển sang trang thanh toán, hóa đơn tự động xác nhận sau khi thanh toán thành công.</p>
        </div>
    );
};

const PayBillsModal = ({ qrData, loadingQr, onClose, onSubmitted }) => {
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
                        <AutoPaymentPanel qrData={qrData} />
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
                                    {qrData.bankInfo ? (
                                        <>
                                            Chưa tạo được mã QR cho ngân hàng này. Hãy chuyển khoản theo thông tin sau:{' '}
                                            <span className="font-semibold">
                                                {qrData.bankInfo.bank} · {qrData.bankInfo.accountNumber} · {qrData.bankInfo.accountName}
                                            </span>
                                            , nội dung <span className="font-semibold">{qrData.description}</span>.
                                        </>
                                    ) : 'Chủ nhà chưa cấu hình số tài khoản ngân hàng. Bạn vẫn có thể thanh toán trực tiếp và tải lên ảnh biên lai bên dưới.'}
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

export default PayBillsModal;
