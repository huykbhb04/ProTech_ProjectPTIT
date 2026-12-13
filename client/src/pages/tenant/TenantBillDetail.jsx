import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
    ArrowLeft, Building2, CircleAlert, CircleCheck, Clock, Droplets, Loader2, Phone, Sparkles, Wallet, Zap
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import billService from '../../services/billService';
import PayBillsModal from '../../components/tenant/PayBillsModal';
import { money, dateVN } from '../../utils/billFormat';

const FONT = { fontFamily: "'Be Vietnam Pro', sans-serif" };

const STATUS_META = {
    paid: { label: 'Đã thanh toán', badge: 'bg-emerald-50 text-emerald-700' },
    pending_approval: { label: 'Chờ duyệt', badge: 'bg-blue-50 text-blue-700' },
    confirmed: { label: 'Chưa thanh toán', badge: 'bg-[#ffdad6] text-[#ba1a1a]' },
    overdue: { label: 'Quá hạn', badge: 'bg-[#ffdad6] text-[#ba1a1a]' },
    cancelled: { label: 'Đã hủy', badge: 'bg-gray-100 text-gray-600' },
};

const METHOD_LABEL = { qr: 'VietQR', transfer: 'Chuyển khoản', cash: 'Tiền mặt', vnpay: 'VNPAY', momo: 'MoMo' };

const meterDetail = (oldValue, newValue, consumption, amount, unit) => {
    if (newValue === null || newValue === undefined) return 'Không có chỉ số';
    const used = Number(consumption || 0);
    const unitPrice = used > 0 && amount > 0 ? ` × ${money(amount / used)}` : '';
    return `Số cũ ${oldValue} → số mới ${newValue} · ${used} ${unit}${unitPrice}`;
};

const TenantBillDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [bill, setBill] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [payment, setPayment] = useState({ open: false, loading: false, data: null });

    const fetchBill = useCallback(() => billService.getBillDetail(id)
        .then((data) => {
            setBill(data);
            setError('');
        })
        .catch((err) => setError(err.response?.data?.message || 'Không tải được hóa đơn.'))
        .finally(() => setLoading(false)), [id]);

    useEffect(() => { fetchBill(); }, [fetchBill]);

    const openPayment = async () => {
        setPayment({ open: true, loading: true, data: null });
        try {
            const data = await billService.getPayAllQR([bill.bill_id]);
            setPayment({ open: true, loading: false, data });
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không tải được thông tin thanh toán.');
            setPayment({ open: false, loading: false, data: null });
        }
    };

    const closePayment = () => setPayment({ open: false, loading: false, data: null });

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <Loader2 size={24} className="animate-spin text-[#737686]" />
            </div>
        );
    }

    if (error || !bill) {
        return (
            <div className="flex items-center justify-center min-h-[400px] flex-col gap-4" style={FONT}>
                <CircleAlert size={40} className="text-[#ba1a1a]" />
                <p className="font-semibold text-[#434655]">{error}</p>
                <button onClick={() => navigate('/tenant/bills')} className="px-4 py-2 rounded-lg bg-[#2563eb] text-white text-sm font-semibold">
                    Quay lại
                </button>
            </div>
        );
    }

    const meta = STATUS_META[bill.status] || { label: bill.status, badge: 'bg-gray-100 text-gray-600' };
    const payable = ['confirmed', 'overdue'].includes(bill.status);
    const month = String(bill.month).padStart(2, '0');
    const lines = [
        { icon: Building2, name: 'Tiền phòng', detail: `Phòng ${bill.room_number} - ${bill.building_name}`, amount: bill.rent_price },
        {
            icon: Zap, name: 'Tiền điện', amount: bill.electric_cost,
            detail: meterDetail(bill.old_electric, bill.electric_reading, bill.electricity_consumption, bill.electric_cost, 'kWh'),
        },
        {
            icon: Droplets, name: 'Tiền nước', amount: bill.water_cost,
            detail: meterDetail(bill.old_water, bill.water_reading, bill.water_consumption, bill.water_cost, 'm³'),
        },
        ...(bill.service_items || []).map((item) => ({ icon: Sparkles, name: item.name, detail: 'Phí dịch vụ hằng tháng', amount: item.amount })),
    ];

    return (
        <div className="min-h-screen bg-[#faf8ff] p-5 md:p-8" style={FONT}>
            <div className="max-w-3xl mx-auto space-y-5">
                <header className="flex items-start gap-3">
                    <button onClick={() => navigate('/tenant/bills')} aria-label="Quay lại" className="p-2 rounded-lg hover:bg-[#f3f3fe]">
                        <ArrowLeft size={20} />
                    </button>
                    <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-3">
                            <h1 className="text-2xl font-semibold text-[#191b23]">Hóa đơn tháng {month}/{bill.year}</h1>
                            <span className={`px-3 py-1 rounded-full text-xs font-bold ${meta.badge}`}>{meta.label}</span>
                        </div>
                        <p className="text-sm text-[#434655] mt-1">
                            Mã {bill.bill_code} · Gửi ngày {dateVN(bill.confirmed_at || bill.created_at)} bởi {bill.landlord_name}
                        </p>
                    </div>
                </header>

                <section className="bg-white border border-[#c3c6d7] rounded-xl overflow-hidden shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#f3f3fe]/60 border-b border-[#c3c6d7]">
                        <span className="flex items-center gap-2 text-sm text-[#434655]">
                            <Clock size={16} /> Hạn thanh toán
                        </span>
                        <span className={`text-base font-bold ${bill.status === 'overdue' ? 'text-[#ba1a1a]' : 'text-[#191b23]'}`}>
                            {dateVN(bill.due_date)}
                        </span>
                    </div>

                    <ul className="divide-y divide-[#c3c6d7]">
                        {lines.map(({ icon: Icon, name, detail, amount }) => (
                            <li key={name} className="flex items-center justify-between gap-4 px-5 py-3.5">
                                <div className="flex items-center gap-3 min-w-0">
                                    {Icon && <Icon size={20} className="text-[#737686] shrink-0" />}
                                    <div className="min-w-0">
                                        <p className="text-base font-medium text-[#191b23]">{name}</p>
                                        <p className="text-sm text-[#434655]">{detail}</p>
                                    </div>
                                </div>
                                <p className="text-base font-semibold text-[#191b23] whitespace-nowrap">{money(amount)}</p>
                            </li>
                        ))}
                        {Number(bill.discount) > 0 && (
                            <li className="flex items-center justify-between gap-4 px-5 py-3.5">
                                <p className="text-base font-medium text-[#191b23]">Giảm giá</p>
                                <p className="text-base font-semibold text-emerald-700">-{money(bill.discount)}</p>
                            </li>
                        )}
                    </ul>

                    <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 bg-[#f3f3fe] border-t border-[#c3c6d7]">
                        <div>
                            <p className="text-sm text-[#434655]">Tổng cộng</p>
                            <p className="text-2xl font-bold text-[#004ac6]">{money(bill.total_amount)}</p>
                        </div>
                        {payable && (
                            <button
                                onClick={openPayment}
                                className="flex items-center gap-2 px-6 py-3 rounded-lg bg-[#2563eb] hover:bg-[#004ac6] text-white text-sm font-semibold"
                            >
                                <Wallet size={18} /> Thanh toán
                            </button>
                        )}
                        {bill.status === 'pending_approval' && (
                            <span className="px-4 py-2.5 rounded-lg bg-blue-50 text-blue-700 text-sm font-semibold">
                                Đang chờ chủ nhà xác nhận thanh toán
                            </span>
                        )}
                        {bill.status === 'paid' && (
                            <span className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-sm font-semibold">
                                <CircleCheck size={16} />
                                Đã thanh toán {dateVN(bill.paid_at)}
                                {METHOD_LABEL[bill.payment_method] ? ` · ${METHOD_LABEL[bill.payment_method]}` : ''}
                            </span>
                        )}
                    </div>
                </section>

                {bill.landlord_phone && (
                    <p className="flex items-center gap-2 text-sm text-[#434655]">
                        <Phone size={16} className="text-[#737686]" />
                        Cần đối chiếu? Gọi {bill.landlord_name}:
                        <a href={`tel:${bill.landlord_phone}`} className="font-semibold text-[#004ac6] hover:underline">{bill.landlord_phone}</a>
                    </p>
                )}
            </div>

            {payment.open && (
                <PayBillsModal
                    qrData={payment.data}
                    loadingQr={payment.loading}
                    onClose={closePayment}
                    onSubmitted={() => {
                        closePayment();
                        fetchBill();
                    }}
                />
            )}
        </div>
    );
};

export default TenantBillDetail;
