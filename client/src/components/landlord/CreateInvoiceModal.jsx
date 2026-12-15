import React, { useEffect, useState } from 'react';
import { Droplets, Loader2, Save, Send, X, Zap } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../services/api';
import billService from '../../services/billService';
import { money, dateVN, toDateInput } from '../../utils/billFormat';

const INPUT = 'w-full px-3 py-2.5 rounded-lg border border-[#e2e8f0] text-sm text-[#191b23] bg-white focus:outline-none focus:border-[#004ac6] focus:ring-2 focus:ring-[#004ac6]/15';
const LABEL = 'block text-sm font-semibold text-[#0c1a3a] mb-1.5';

const OLD_SOURCE = {
    previous_bill: 'Theo hóa đơn trước',
    handover: 'Theo chỉ số bàn giao',
};

// The next time the contract's payment day comes round, else a week from today.
const defaultDueDate = (paymentDay) => {
    const due = new Date();
    const day = Number(paymentDay);
    if (day >= 1 && day <= 28) {
        if (due.getDate() >= day) due.setMonth(due.getMonth() + 1, day);
        else due.setDate(day);
    } else {
        due.setDate(due.getDate() + 7);
    }
    return toDateInput(due);
};

const EMPTY_READINGS = { electricity_old: '', electricity_new: '', water_old: '', water_new: '' };

const MeterFields = ({ type, title, unit, icon, form, line, onChange }) => {
    const oldKey = `${type}_old`;
    const newKey = `${type}_new`;
    const oldValue = line?.old_source ? line.old : form[oldKey];
    const tooLow = form[newKey] !== '' && oldValue !== '' && oldValue !== null
        && Number(form[newKey]) < Number(oldValue);

    return (
        <fieldset className="rounded-xl border border-[#e2e8f0] p-4">
            <legend className="flex items-center gap-1.5 px-1 text-sm font-bold text-[#0c1a3a]">
                {icon}
                {title}
            </legend>
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label className={LABEL} htmlFor={oldKey}>Số cũ ({unit})</label>
                    <input
                        id={oldKey}
                        type="number"
                        min="0"
                        step="1"
                        required
                        readOnly={!line || Boolean(line.old_source)}
                        value={oldValue ?? ''}
                        onChange={(e) => onChange(oldKey, e.target.value)}
                        className={`${INPUT} read-only:bg-[#f3f3fe] read-only:text-[#434655]`}
                    />
                </div>
                <div>
                    <label className={LABEL} htmlFor={newKey}>Số mới ({unit})</label>
                    <input
                        id={newKey}
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={form[newKey]}
                        onChange={(e) => onChange(newKey, e.target.value)}
                        aria-invalid={tooLow}
                        className={`${INPUT} ${tooLow ? '!border-[#ba1a1a]' : ''}`}
                    />
                </div>
            </div>
            {tooLow ? (
                <p className="mt-2 text-xs font-semibold text-[#ba1a1a]">Số mới không thể nhỏ hơn số cũ.</p>
            ) : line?.consumption !== null && line?.consumption !== undefined ? (
                <p className="mt-2 text-xs text-[#434655]">
                    Dùng {line.consumption} {unit}
                    {line.unit_price !== null ? ` × ${money(line.unit_price)}` : ' (giá bậc thang)'}
                    {' = '}
                    <span className="font-bold text-[#191b23]">{money(line.amount)}</span>
                </p>
            ) : line ? (
                <p className="mt-2 text-xs text-[#737686]">
                    {line.old_source ? OLD_SOURCE[line.old_source] : 'Chưa có số cũ, vui lòng nhập'}
                    {line.unit_price !== null ? ` · ${money(line.unit_price)}/${unit}` : ' · giá bậc thang'}
                </p>
            ) : null}
            {line?.unusual && !tooLow && (
                <p className="mt-1 text-xs font-semibold text-amber-700">Cao hơn 3 lần mức trung bình, hãy kiểm tra lại số mới.</p>
            )}
        </fieldset>
    );
};

const SummaryRow = ({ label, value }) => (
    <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-[#434655]">{label}</span>
        <span className="font-semibold text-[#191b23]">{value}</span>
    </div>
);

// Passing `bill` (an invoice that is not paid yet) turns the form into an editor for it.
const CreateInvoiceModal = ({ bill, onClose, onCreated }) => {
    const editing = Boolean(bill);
    const [contracts, setContracts] = useState(null);
    const [form, setForm] = useState(() => (editing ? {
        contract_id: String(bill.contract_id),
        billing_month: String(bill.billing_month).slice(0, 7),
        due_date: String(bill.due_date).slice(0, 10),
        room_rent: String(Math.round(Number(bill.room_rent))),
        electricity_old: String(bill.electricity_old ?? ''),
        electricity_new: String(bill.electricity_new ?? ''),
        water_old: String(bill.water_old ?? ''),
        water_new: String(bill.water_new ?? ''),
    } : {
        contract_id: '',
        billing_month: toDateInput(new Date()).slice(0, 7),
        due_date: '',
        room_rent: '',
        ...EMPTY_READINGS,
    }));
    const [preview, setPreview] = useState({ key: '', data: null, error: '' });
    const [sending, setSending] = useState(false);

    useEffect(() => {
        if (editing) return;
        api.get('/contracts/landlord/list')
            .then((res) => setContracts((res.data || []).filter((c) => c.status === 'active')))
            .catch(() => {
                setContracts([]);
                toast.error('Không tải được danh sách hợp đồng.');
            });
    }, [editing]);

    const payload = {
        contract_id: form.contract_id,
        billing_month: form.billing_month,
        room_rent: form.room_rent,
        electricity_old: form.electricity_old,
        electricity_new: form.electricity_new,
        water_old: form.water_old,
        water_new: form.water_new,
    };
    const payloadKey = JSON.stringify(payload);

    // The server does the arithmetic, so what the landlord sees is what gets saved.
    useEffect(() => {
        const request = JSON.parse(payloadKey);
        if (!request.contract_id || !request.billing_month) return undefined;
        let stale = false;
        const timer = setTimeout(() => {
            (editing ? billService.previewBillEdit(bill.bill_id, request) : billService.previewBill(request))
                .then((data) => { if (!stale) setPreview({ key: payloadKey, data, error: '' }); })
                .catch((err) => {
                    if (!stale) setPreview({ key: payloadKey, data: null, error: err.response?.data?.message || 'Không tính được hóa đơn.' });
                });
        }, 300);
        return () => {
            stale = true;
            clearTimeout(timer);
        };
    }, [payloadKey, editing, bill?.bill_id]);

    const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));

    const selectContract = (contractId) => {
        const contract = contracts.find((c) => String(c.contract_id) === contractId);
        setForm((prev) => ({
            ...prev,
            ...EMPTY_READINGS,
            contract_id: contractId,
            room_rent: contract ? String(Math.round(Number(contract.monthly_price))) : '',
            due_date: contract ? defaultDueDate(contract.payment_day) : '',
        }));
    };

    // Keep the last numbers on screen while recalculating, but only for this contract.
    const data = preview.data && JSON.parse(preview.key).contract_id === form.contract_id
        && JSON.parse(preview.key).billing_month === form.billing_month ? preview.data : null;
    const upToDate = preview.key === payloadKey;
    const total = upToDate ? data?.total : null;
    const canSend = !sending && total !== null && total !== undefined && !data?.existing_bill_id && form.due_date;

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!canSend) return;
        setSending(true);
        try {
            const invoice = { ...payload, due_date: form.due_date };
            const result = editing
                ? await billService.updateBill(bill.bill_id, invoice)
                : await billService.createBill(invoice);
            toast.success(result.message || 'Đã gửi hóa đơn cho người thuê.');
            onCreated();
            onClose();
        } catch (err) {
            toast.error(err.response?.data?.message || (editing ? 'Không thể lưu hóa đơn.' : 'Không thể gửi hóa đơn.'));
            setSending(false);
        }
    };

    const [year, month] = form.billing_month.split('-');

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={onClose} />
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="invoice-modal-title"
                className="relative bg-white rounded-2xl w-full max-w-lg max-h-[92vh] shadow-xl flex flex-col overflow-hidden"
                style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
            >
                <div className="flex items-center justify-between px-6 py-4 border-b border-[#e2e8f0] bg-[#faf8ff]">
                    <h3 id="invoice-modal-title" className="text-xl font-bold text-[#0c1a3a]">{editing ? 'Sửa hóa đơn' : 'Tạo hóa đơn mới'}</h3>
                    <button type="button" onClick={onClose} aria-label="Đóng" className="p-2 rounded-lg hover:bg-[#f1f4fb]">
                        <X size={18} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col min-h-0">
                    <div className="overflow-y-auto p-6 space-y-4">
                        {editing ? (
                            <div className="rounded-lg bg-[#f3f3fe] px-3 py-2.5 text-sm text-[#191b23]">
                                <span className="font-bold">Phòng {bill.room_number}</span> · {bill.tenant_name}
                                <span className="block text-xs text-[#737686]">Hóa đơn #{bill.bill_id} · chưa thanh toán</span>
                            </div>
                        ) : (
                        <div>
                            <label className={LABEL} htmlFor="contract_id">Hợp đồng đang hoạt động</label>
                            <select
                                id="contract_id"
                                required
                                value={form.contract_id}
                                onChange={(e) => selectContract(e.target.value)}
                                className={INPUT}
                            >
                                <option value="">{contracts === null ? 'Đang tải...' : '-- Chọn hợp đồng --'}</option>
                                {contracts?.map((c) => (
                                    <option key={c.contract_id} value={c.contract_id}>
                                        Phòng {c.room_number} · {c.tenant_name} · {money(c.monthly_price)}/tháng
                                    </option>
                                ))}
                            </select>
                            {contracts?.length === 0 && (
                                <p className="mt-1 text-xs text-[#737686]">Chưa có hợp đồng nào đang hoạt động.</p>
                            )}
                        </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className={LABEL} htmlFor="billing_month">Kỳ hóa đơn</label>
                                <input
                                    id="billing_month"
                                    type="month"
                                    required
                                    disabled={editing}
                                    value={form.billing_month}
                                    onChange={(e) => setField('billing_month', e.target.value)}
                                    className={`${INPUT} disabled:bg-[#f3f3fe] disabled:text-[#434655]`}
                                />
                            </div>
                            <div>
                                <label className={LABEL} htmlFor="due_date">Hạn thanh toán</label>
                                <input
                                    id="due_date"
                                    type="date"
                                    required
                                    min={editing ? [toDateInput(new Date()), form.due_date].sort()[0] : toDateInput(new Date())}
                                    value={form.due_date}
                                    onChange={(e) => setField('due_date', e.target.value)}
                                    className={INPUT}
                                />
                            </div>
                        </div>

                        {form.contract_id && preview.error && upToDate && (
                            <p className="rounded-lg bg-[#ffdad6] px-3 py-2 text-sm text-[#ba1a1a]">{preview.error}</p>
                        )}
                        {data?.existing_bill_id && (
                            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                                Hợp đồng này đã có hóa đơn tháng {month}/{year}. Hãy chọn kỳ khác.
                            </p>
                        )}

                        {form.contract_id && (
                            <>
                                <MeterFields
                                    type="electricity" title="Điện" unit="kWh"
                                    icon={<Zap size={15} className="text-amber-500" />}
                                    form={form} line={data?.electricity} onChange={setField}
                                />
                                <MeterFields
                                    type="water" title="Nước" unit="m³"
                                    icon={<Droplets size={15} className="text-[#2563eb]" />}
                                    form={form} line={data?.water} onChange={setField}
                                />

                                <div>
                                    <label className={LABEL} htmlFor="room_rent">Tiền phòng (đ)</label>
                                    <input
                                        id="room_rent"
                                        type="number"
                                        min="0"
                                        required
                                        value={form.room_rent}
                                        onChange={(e) => setField('room_rent', e.target.value)}
                                        className={INPUT}
                                    />
                                </div>

                                {data && (
                                    <div className="rounded-xl bg-[#f3f3fe] p-4 space-y-2">
                                        <SummaryRow label="Tiền phòng" value={money(data.room_rent)} />
                                        <SummaryRow label="Tiền điện" value={data.electricity.amount === null ? '—' : money(data.electricity.amount)} />
                                        <SummaryRow label="Tiền nước" value={data.water.amount === null ? '—' : money(data.water.amount)} />
                                        {Object.entries(data.service_fees).map(([name, fee]) => (
                                            <SummaryRow key={name} label={name} value={money(fee)} />
                                        ))}
                                        <div className="flex items-center justify-between gap-3 border-t border-[#c3c6d7] pt-2">
                                            <span className="text-sm font-bold text-[#0c1a3a]">Tổng cộng</span>
                                            <span className="text-xl font-bold text-[#004ac6]" aria-live="polite">
                                                {total === null || total === undefined ? '—' : money(total)}
                                            </span>
                                        </div>
                                        {form.due_date && (
                                            <p className="text-xs text-[#737686]">Hạn thanh toán {dateVN(form.due_date)}</p>
                                        )}
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    <div className="px-6 py-4 border-t border-[#e2e8f0]">
                        <button
                            type="submit"
                            disabled={!canSend}
                            className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-[#2563eb] hover:bg-[#004ac6] text-white font-bold transition-colors disabled:opacity-50"
                        >
                            {sending ? <Loader2 size={16} className="animate-spin" /> : editing ? <Save size={16} /> : <Send size={16} />}
                            {sending ? (editing ? 'Đang lưu...' : 'Đang gửi...') : (editing ? 'Lưu thay đổi' : 'Gửi hóa đơn cho người thuê')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default CreateInvoiceModal;
