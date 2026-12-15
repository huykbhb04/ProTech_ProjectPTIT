import { formatMoney } from './booking.js';

const STATUS = {
    pending: { label: 'Chờ xác nhận', color: '#b45309' },
    confirmed: { label: 'Chưa thanh toán', color: '#c0262d' },
    overdue: { label: 'Quá hạn', color: '#c0262d' },
    pending_approval: { label: 'Chờ duyệt', color: '#2563eb' },
    paid: { label: 'Đã thanh toán', color: '#15803d' },
    cancelled: { label: 'Đã hủy', color: '#737686' },
};

export const billStatus = status => STATUS[status] || { label: status, color: '#737686' };
export const isPayable = status => status === 'confirmed' || status === 'overdue';

export const summarizeBills = bills => {
    const payable = bills.filter(bill => isPayable(bill.status));
    return {
        unpaid: bills.filter(bill => bill.status !== 'paid' && bill.status !== 'cancelled').length,
        payableIds: payable.map(bill => bill.bill_id),
        payableTotal: payable.reduce((sum, bill) => sum + Number(bill.total_amount || 0), 0),
    };
};

const meter = (before, after, consumption, amount, unit) => {
    if (after === null || after === undefined) return 'Không có chỉ số';
    const used = Number(consumption || 0);
    const price = used > 0 && amount > 0 ? ` × ${formatMoney(amount / used)}` : '';
    return `Số cũ ${before} → số mới ${after} · ${used} ${unit}${price}`;
};

export const billLines = bill => [
    { name: 'Tiền phòng', detail: `Phòng ${bill.room_number}`, amount: bill.rent_price },
    {
        name: 'Tiền điện', amount: bill.electric_cost,
        detail: meter(bill.old_electric, bill.electric_reading, bill.electricity_consumption, bill.electric_cost, 'kWh'),
    },
    {
        name: 'Tiền nước', amount: bill.water_cost,
        detail: meter(bill.old_water, bill.water_reading, bill.water_consumption, bill.water_cost, 'm³'),
    },
    ...(bill.service_items || []).map(item => ({ name: item.name, detail: item.name.startsWith('Phí dịch vụ') ? 'Phí mỗi người × số người ở' : 'Phí hằng tháng', amount: item.amount })),
];

// Server dates are timestamps, so read the day in the phone's zone instead of cutting the string.
export const localDate = value => {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '—';
    const two = number => String(number).padStart(2, '0');
    return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;
};

export const parseJson = (value, fallback) => {
    if (typeof value !== 'string') return value ?? fallback;
    try { return JSON.parse(value) ?? fallback; } catch { return fallback; }
};

export const includedServices = value => {
    const services = parseJson(value, []);
    return Array.isArray(services) ? services.filter(item => item?.included && item.name) : [];
};
