import React, { useState } from 'react';
import { Banknote, CircleCheck, Loader2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import billService from '../../services/billService';
import CallLandlordButton from './CallLandlordButton';
import { submitCheckoutForm } from '../../utils/checkoutForm';
import { money } from '../../utils/billFormat';

const FONT = { fontFamily: "'Be Vietnam Pro', sans-serif" };

const AUTO_METHODS = [
    ['vietqr', 'VietQR'],
    ['vnpay', 'VNPAY'],
    ['momo', 'MoMo'],
];

const AUTO_METHOD_LABEL = { vietqr: 'VietQR (SePay)', vnpay: 'VNPAY', momo: 'MoMo' };

// `billIds`, `total` and `landlords` describe what is being paid. `onCashSent`
// lets the page behind reload while this popup stays open to offer the call.
const PayBillsModal = ({ billIds, total, landlords, onClose, onCashSent }) => {
    const [autoMethod, setAutoMethod] = useState('vietqr');
    const [busy, setBusy] = useState(''); // '' | 'auto' | 'cash'
    const [cashSent, setCashSent] = useState(false);

    // All 3 methods redirect to a hosted checkout page; the server confirms the
    // payment when the tenant lands back on /payment/vnpay-return.
    const payOnline = async () => {
        try {
            setBusy('auto');
            const res = await billService.createBillPayment({ method: autoMethod, billIds });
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
            setBusy('');
        }
    };

    const payCash = async () => {
        try {
            setBusy('cash');
            await billService.payBillsWithCash(billIds);
            setCashSent(true);
            onCashSent();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không gửi được yêu cầu thanh toán tiền mặt.');
        } finally {
            setBusy('');
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="pay-bills-title"
                className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden"
                style={FONT}
            >
                <div className="flex items-center justify-between px-6 py-4 border-b border-[#c3c6d7]">
                    <div>
                        <h3 id="pay-bills-title" className="text-lg font-bold text-[#191b23]">Thanh toán hóa đơn</h3>
                        <p className="text-xs text-[#434655] mt-0.5">
                            {billIds.length} hóa đơn • Tổng cộng <span className="font-semibold text-[#004ac6]">{money(total)}</span>
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-[#f3f3fe]" aria-label="Đóng">
                        <X size={18} />
                    </button>
                </div>

                {cashSent ? (
                    <div className="overflow-y-auto p-6 space-y-4 text-center">
                        <CircleCheck size={40} className="mx-auto text-emerald-600" />
                        <div>
                            <p className="text-base font-bold text-[#191b23]">Đang chờ chủ trọ duyệt</p>
                            <p className="text-sm text-[#434655] mt-1">
                                Bạn đã chọn trả {money(total)} bằng tiền mặt. Hãy gọi chủ trọ để hẹn đưa tiền.
                            </p>
                        </div>
                        {landlords.map((landlord) => (
                            <CallLandlordButton key={`${landlord.name}-${landlord.phone}`} {...landlord} className="w-full" />
                        ))}
                        <button
                            type="button"
                            onClick={onClose}
                            className="w-full py-2.5 rounded-lg border border-[#c3c6d7] text-sm font-medium text-[#434655] hover:bg-[#f3f3fe]"
                        >
                            Đóng
                        </button>
                    </div>
                ) : (
                    <div className="overflow-y-auto p-6 space-y-4">
                        <div>
                            <p className="text-sm font-semibold text-[#191b23] mb-2">Thanh toán tự động</p>
                            <div className="grid grid-cols-3 gap-2">
                                {AUTO_METHODS.map(([value, label]) => (
                                    <button
                                        key={value}
                                        type="button"
                                        aria-pressed={autoMethod === value}
                                        onClick={() => setAutoMethod(value)}
                                        className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                                            autoMethod === value
                                                ? 'bg-[#f3f3fe] text-[#004ac6] border-[#2563eb]'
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
                            onClick={payOnline}
                            disabled={Boolean(busy)}
                            className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#2563eb] hover:bg-[#004ac6] text-white text-sm font-semibold disabled:opacity-60"
                        >
                            {busy === 'auto' && <Loader2 size={16} className="animate-spin" />}
                            {busy === 'auto' ? 'Đang chuyển hướng...' : `Thanh toán qua ${AUTO_METHOD_LABEL[autoMethod]}`}
                        </button>
                        <p className="text-xs text-[#737686] text-center">Hóa đơn tự xác nhận sau khi thanh toán thành công.</p>

                        <div className="border-t border-[#c3c6d7] pt-4 space-y-2">
                            <button
                                type="button"
                                onClick={payCash}
                                disabled={Boolean(busy)}
                                className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-[#2563eb] text-[#004ac6] text-sm font-semibold hover:bg-[#f3f3fe] disabled:opacity-60"
                            >
                                {busy === 'cash' ? <Loader2 size={16} className="animate-spin" /> : <Banknote size={18} />}
                                Thanh toán tiền mặt
                            </button>
                            <p className="text-xs text-[#737686] text-center">
                                Bấm là hóa đơn chuyển sang chờ chủ trọ duyệt, bạn đưa tiền trực tiếp cho chủ trọ.
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default PayBillsModal;
