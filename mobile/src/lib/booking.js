const two = number => String(number).padStart(2, '0');
const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

// The server expects local calendar dates, so never go through toISOString().
export const upcomingDays = (now, count) => Array.from({ length: count }, (_, offset) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return {
        value: `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`,
        label: `${WEEKDAYS[day.getDay()]} ${two(day.getDate())}/${two(day.getMonth() + 1)}`,
    };
});

const SLOTS = Array.from({ length: 25 }, (_, index) => {
    const minutes = 8 * 60 + index * 30;
    return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
});

// The server rejects appointments less than one hour from now.
export const openSlots = (date, now) => SLOTS.filter(slot =>
    new Date(`${date}T${slot}:00`).getTime() >= now.getTime() + 60 * 60 * 1000);

const STATUS = {
    pending: { label: 'Chờ xác nhận', color: '#b45309' },
    confirmed: { label: 'Đã xác nhận', color: '#2563eb' },
    completed: { label: 'Đã xem phòng', color: '#15803d' },
    rejected: { label: 'Bị từ chối', color: '#c0262d' },
    cancelled: { label: 'Đã hủy', color: '#737686' },
};

export const bookingStatus = status => STATUS[status] || { label: status, color: '#737686' };
export const canCancel = status => status === 'pending' || status === 'confirmed';
export const canMakeContract = status => status === 'completed';

export const formatDate = value => {
    const [year, month, day] = String(value || '').slice(0, 10).split('-');
    return day ? `${day}/${month}/${year}` : '';
};

export const formatMoney = value => {
    if (value === null || value === undefined || value === '') return '—';
    return `${String(Math.round(Number(value))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;
};

const FEATURES = [
    ['has_ac', 'Điều hòa'],
    ['has_water_heater', 'Nóng lạnh'],
    ['has_wifi', 'Wifi'],
    ['has_parking', 'Chỗ để xe'],
    ['has_private_bathroom', 'Vệ sinh khép kín'],
    ['has_balcony', 'Ban công'],
    ['has_window', 'Cửa sổ'],
    ['has_elevator', 'Thang máy'],
    ['allow_pets', 'Cho nuôi thú cưng'],
];

export const roomFeatures = room => FEATURES.filter(([key]) => Number(room[key]) === 1).map(([, label]) => label);

const CONTRACT_STATUS = {
    draft: 'Chưa ký',
    signed_by_tenant: 'Chờ chủ nhà ký',
    active: 'Đang hiệu lực',
    expired: 'Hết hạn',
    terminated: 'Đã kết thúc',
    rejected: 'Bị từ chối',
    cancelled: 'Đã hủy',
};

export const contractStatus = status => CONTRACT_STATUS[status] || status;
