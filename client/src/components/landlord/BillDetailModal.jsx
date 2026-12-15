import React, { useCallback, useEffect, useState } from 'react';
import {
    ArrowRight, CircleAlert, CircleCheck, CircleX, CreditCard, ExternalLink,
    Gauge, Loader2, Pencil, Printer, Trash2, X
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../services/api';
import billService from '../../services/billService';
import { money, dateVN } from '../../utils/billFormat';

const STATUS = {
    paid: { label: 'Đã hoàn tất thanh toán', badge: 'bg-emerald-100 text-emerald-700' },
    pending_approval: { label: 'Chờ xác nhận thanh toán', badge: 'bg-amber-100 text-amber-700' },
    confirmed: { label: 'Chờ thanh toán', badge: 'bg-blue-100 text-blue-700' },
    overdue: { label: 'Đã quá hạn thanh toán', badge: 'bg-red-100 text-red-700' },
};

// Hóa đơn chỉ sửa hoặc xóa được khi người thuê chưa thanh toán.
const STATUS_EDITABLE = ['confirmed', 'overdue'];

// Khi in, chỉ giữ lại hộp thoại hóa đơn (ẩn trang phía sau và các nút).
const PRINT_CSS = `
@media print {
    body * { visibility: hidden !important; }
    #bill-print-area, #bill-print-area * { visibility: visible !important; }
    #bill-print-area { position: fixed !important; inset: 0 !important; max-height: none !important; max-width: none !important; box-shadow: none !important; border-radius: 0 !important; overflow: visible !important; }
    #bill-print-area .no-print { display: none !important; }
}`;

const Card = ({ title, icon, tone = 'white', children }) => {
    const tones = {
        white: 'bg-white border-[#e2e8f0]',
        amber: 'bg-amber-50 border-amber-200',
    };
    return (
        <div className={`border rounded-xl p-4 ${tones[tone]}`}>
            <h4 className={`text-sm font-bold mb-3 flex items-center gap-2 ${tone === 'amber' ? 'text-amber-900' : 'text-[#0c1a3a]'}`}>
                {icon}
                {title}
            </h4>
            {children}
        </div>
    );
};

const Meter = ({ label, unit, tint, oldValue, newValue, used }) => (
    <div className="bg-[#f3f3fe]/60 border border-[#e2e8f0] rounded-lg p-3">
        <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-[#434655] uppercase">{label} ({unit})</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${tint}`}>{used ?? 0} {unit}</span>
        </div>
        <div className="text-base font-bold text-[#191b23] flex items-center gap-2">
            <span>{oldValue ?? '—'}</span>
            <ArrowRight size={16} className="text-[#737686]" />
            <span>{newValue ?? '—'}</span>
        </div>
    </div>
);

const PaymentInfo = ({ bill }) => {
    if (bill.payment_proof_url) {
        return (
            <Card title="Thông tin thanh toán" icon={<CreditCard size={18} className="text-[#2563eb]" />}>
                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-sm bg-[#f3f3fe]/60 rounded-lg p-3">
                        <div>
                            <p className="text-[#737686]">Người gửi</p>
                            <p className="font-bold text-[#191b23]">{bill.tenant_name}</p>
                        </div>
                        <div>
                            <p className="text-[#737686]">Mã giao dịch</p>
                            <p className="font-bold text-[#191b23]">{bill.transaction_ref || 'N/A'}</p>
                        </div>
                        <div className="col-span-2">
                            <p className="text-[#737686]">Ghi chú</p>
                            <p className="font-medium text-[#191b23]">{bill.payment_note || 'Không có'}</p>
                        </div>
                    </div>
                    <div>
                        <p className="text-sm font-semibold text-[#434655] mb-2">Ảnh bằng chứng chuyển khoản</p>
                        <div className="relative group rounded-lg overflow-hidden border border-[#e2e8f0] max-w-xs">
                            <img src={bill.payment_proof_url} alt="Bằng chứng chuyển khoản" className="w-full h-auto object-cover" />
                            <a
                                href={bill.payment_proof_url}
                                target="_blank"
                                rel="noreferrer"
                                className="no-print absolute inset-0 bg-black/50 flex items-center justify-center gap-2 text-white font-bold opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                                <ExternalLink size={16} /> Xem ảnh gốc
                            </a>
                        </div>
                    </div>
                </div>
            </Card>
        );
    }

    if (bill.payment_method === 'cash' && ['pending_approval', 'paid'].includes(bill.status)) {
        return (
            <Card tone="amber" title="Thông tin thanh toán" icon={<CreditCard size={18} className="text-amber-600" />}>
                <p className="text-sm text-amber-800">
                    {bill.status === 'paid'
                        ? 'Đã thu bằng tiền mặt.'
                        : `${bill.tenant_name} chọn trả tiền mặt. Bấm "Xác nhận đã nhận tiền" sau khi bạn đã nhận đủ.`}
                </p>
            </Card>
        );
    }

    return (
        <Card title="Thông tin thanh toán" icon={<CreditCard size={18} className="text-[#2563eb]" />}>
            <div className="flex flex-col items-center justify-center py-6 text-[#737686] bg-[#f3f3fe]/60 rounded-lg border-2 border-dashed border-[#e2e8f0]">
                <CircleAlert className="w-7 h-7 mb-2" />
                <p className="text-sm">Chưa có thông tin thanh toán từ người thuê</p>
            </div>
        </Card>
    );
};

const BillDetailModal = ({ billId, onClose, onChanged, onEdit }) => {
    const [bill, setBill] = useState(null);
    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState(false);

    const fetchBill = useCallback(async () => {
        try {
            const res = await api.get(`/bills/${billId}`);
            setBill(res.data);
        } catch (error) {
            console.error('Error fetching bill:', error);
            setBill(null);
        } finally {
            setLoading(false);
        }
    }, [billId]);

    useEffect(() => { fetchBill(); }, [fetchBill]);

    // Esc đóng popup; khóa cuộn trang phía sau.
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('keydown', onKey);
            document.body.style.overflow = previous;
        };
    }, [onClose]);

    // Chạy một thao tác trên hóa đơn rồi tải lại hóa đơn và danh sách phía sau.
    const act = async (confirmText, request, successText) => {
        if (!window.confirm(confirmText)) return;
        setProcessing(true);
        try {
            await request();
            if (successText) toast.success(successText);
        } catch (error) {
            console.error('Bill action failed:', error);
            toast.error(error.response?.data?.message || 'Có lỗi xảy ra');
        } finally {
            // Tải lại cả khi lỗi: thường là do trạng thái hóa đơn vừa đổi.
            await fetchBill();
            onChanged?.();
            setProcessing(false);
        }
    };

    const approve = () => act(
        bill.payment_method === 'cash' ? 'Bạn đã nhận đủ tiền mặt?' : 'Xác nhận thông tin chuyển khoản chính xác?',
        () => api.put(`/bills/${billId}/approve-payment`),
        'Đã xác nhận thanh toán thành công!'
    );
    const rejectCash = () => act(
        'Trả hóa đơn về "chưa thanh toán"? Người thuê sẽ được thông báo.',
        () => api.put(`/bills/${billId}/reject-cash`),
        'Đã trả hóa đơn về chưa thanh toán.'
    );
    const markPaid = () => act(
        'Xác nhận đã nhận được tiền thanh toán?',
        () => api.put(`/bills/${billId}/mark-paid`, { payment_method: 'cash', payment_note: 'Chủ nhà xác nhận thủ công' }),
        'Đã đánh dấu đã thanh toán!'
    );

    // Hóa đơn bị xóa hẳn nên không tải lại, chỉ đóng popup và làm mới danh sách.
    const remove = async () => {
        if (!window.confirm(`Xóa hóa đơn #${bill.bill_id} (phòng ${bill.room_number})?\nNgười thuê sẽ được báo và không cần thanh toán hóa đơn này. Không thể hoàn tác.`)) return;
        setProcessing(true);
        try {
            await billService.deleteBill(billId);
            toast.success('Đã xóa hóa đơn.');
            onChanged?.();
            onClose();
        } catch (error) {
            console.error('Error deleting bill:', error);
            toast.error(error.response?.data?.message || 'Không thể xóa hóa đơn.');
            await fetchBill();
            onChanged?.();
            setProcessing(false);
        }
    };

    const canModify = bill && STATUS_EDITABLE.includes(bill.status);
    const status = bill && (STATUS[bill.status] || { label: 'Chưa phát hành', badge: 'bg-gray-100 text-gray-700' });
    const actionButton = 'flex items-center justify-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60';

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <style>{PRINT_CSS}</style>
            <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />
            <div
                id="bill-print-area"
                role="dialog"
                aria-modal="true"
                aria-labelledby="bill-modal-title"
                className="relative max-w-4xl w-full bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
            >
                <div className="px-6 py-4 border-b border-[#e2e8f0] flex items-center justify-between bg-white">
                    <div>
                        <h3 id="bill-modal-title" className="text-xl font-bold text-[#191b23]">
                            Chi tiết hóa đơn{bill ? ` #${bill.bill_id}` : ''}
                        </h3>
                        {bill && (
                            <p className="text-sm text-[#434655] mt-0.5">Phòng {bill.room_number} - {bill.tenant_name}</p>
                        )}
                    </div>
                    <div className="no-print flex items-center gap-2">
                        {bill && (
                            <button
                                type="button"
                                onClick={() => window.print()}
                                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-[#434655] border border-[#c3c6d7] rounded-lg hover:bg-[#f3f3fe] transition-colors"
                            >
                                <Printer size={16} /> In hóa đơn
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Đóng"
                            className="p-1.5 text-[#434655] hover:bg-[#f3f3fe] rounded-lg transition-colors ml-1"
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {loading ? (
                    <div className="flex justify-center items-center h-64">
                        <Loader2 className="w-8 h-8 animate-spin text-[#2563eb]" />
                    </div>
                ) : !bill ? (
                    <div className="py-16 text-center text-[#737686]">Không tìm thấy hóa đơn</div>
                ) : (
                    <>
                        <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-12 gap-6 bg-[#f3f3fe]/30">
                            <div className="md:col-span-7 flex flex-col gap-4">
                                <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-2">
                                    <span className={`px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase ${status.badge}`}>
                                        {status.label}
                                    </span>
                                    <span className="text-sm text-[#434655]">
                                        Hạn thanh toán: <strong className="text-[#191b23]">{dateVN(bill.due_date)}</strong>
                                    </span>
                                </div>

                                <Card title="Chỉ số điện nước" icon={<Gauge size={18} className="text-[#2563eb]" />}>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <Meter
                                            label="Điện" unit="kWh" tint="bg-amber-100 text-amber-700"
                                            oldValue={bill.old_electric} newValue={bill.electric_reading} used={bill.electricity_consumption}
                                        />
                                        <Meter
                                            label="Nước" unit="m³" tint="bg-sky-100 text-sky-700"
                                            oldValue={bill.old_water} newValue={bill.water_reading} used={bill.water_consumption}
                                        />
                                    </div>
                                </Card>

                                <PaymentInfo bill={bill} />
                            </div>

                            <div className="md:col-span-5">
                                <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 flex flex-col justify-between h-full">
                                    <div>
                                        <h4 className="text-sm font-bold text-[#191b23] mb-4 pb-2 border-b border-[#e2e8f0]">Tổng cộng</h4>
                                        <div className="space-y-3 text-sm">
                                            {[
                                                ['Tiền phòng', bill.rent_price],
                                                [`Điện (${bill.electricity_consumption ?? 0} kWh)`, bill.electric_cost],
                                                [`Nước (${bill.water_consumption ?? 0} m³)`, bill.water_cost],
                                                ...(bill.service_items?.length
                                                    ? bill.service_items.map((item) => [item.name, item.amount])
                                                    : [['Dịch vụ', bill.service_price]]),
                                            ].map(([label, value]) => (
                                                <div key={label} className="flex justify-between items-center">
                                                    <span className="text-[#434655]">{label}</span>
                                                    <span className="font-semibold text-[#191b23]">{money(value)}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="mt-6 pt-4 border-t border-[#e2e8f0]">
                                        <div className="flex justify-between items-baseline">
                                            <span className="text-sm font-bold text-[#191b23]">Tổng thanh toán</span>
                                            <span className="text-2xl font-bold text-[#2563eb]">{money(bill.total_amount)}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="no-print px-6 py-4 border-t border-[#e2e8f0] bg-white flex flex-wrap justify-end gap-3">
                            {canModify && (
                                <button
                                    type="button"
                                    onClick={remove}
                                    disabled={processing}
                                    className={`${actionButton} mr-auto text-red-600 hover:bg-red-50`}
                                >
                                    <Trash2 size={16} /> Xóa hóa đơn
                                </button>
                            )}
                            {bill.status === 'pending_approval' && bill.payment_method === 'cash' && (
                                <button
                                    type="button"
                                    onClick={rejectCash}
                                    disabled={processing}
                                    className={`${actionButton} border border-red-600 text-red-600 hover:bg-red-50`}
                                >
                                    <CircleX size={16} /> Chưa nhận được tiền
                                </button>
                            )}
                            {canModify && (
                                <button
                                    type="button"
                                    onClick={() => onEdit?.(bill)}
                                    disabled={processing}
                                    className={`${actionButton} border border-[#2563eb] text-[#2563eb] hover:bg-[#2563eb]/5`}
                                >
                                    <Pencil size={16} /> Sửa hóa đơn
                                </button>
                            )}
                            {canModify && (
                                <button
                                    type="button"
                                    onClick={markPaid}
                                    disabled={processing}
                                    className={`${actionButton} bg-green-600 text-white hover:bg-green-700`}
                                >
                                    <CircleCheck size={16} /> {processing ? 'Đang xử lý...' : 'Xác nhận đã nhận tiền (tiền mặt)'}
                                </button>
                            )}
                            {bill.status === 'pending_approval' && (
                                <button
                                    type="button"
                                    onClick={approve}
                                    disabled={processing}
                                    className={`${actionButton} bg-green-600 text-white hover:bg-green-700`}
                                >
                                    <CircleCheck size={16} /> {processing ? 'Đang xử lý...' : 'Xác nhận đã nhận tiền'}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={onClose}
                                className={`${actionButton} bg-[#e7e7f3] text-[#191b23] hover:bg-[#e1e2ed]`}
                            >
                                Đóng
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default BillDetailModal;
