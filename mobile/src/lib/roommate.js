import { parseViDate, toViDate } from './forms.js';

// District centres, the same figures the price model uses (ai_service/app/shared/geo_constants.py).
export const DISTRICTS = {
    'Ba Đình': { lat: 21.0338, lng: 105.8142 },
    'Bắc Từ Liêm': { lat: 21.0644, lng: 105.7483 },
    'Cầu Giấy': { lat: 21.0362, lng: 105.7906 },
    'Đống Đa': { lat: 21.0181, lng: 105.8292 },
    'Hà Đông': { lat: 20.9714, lng: 105.7788 },
    'Hai Bà Trưng': { lat: 21.0058, lng: 105.8576 },
    'Hoàn Kiếm': { lat: 21.0285, lng: 105.8542 },
    'Hoàng Mai': { lat: 20.9762, lng: 105.8545 },
    'Long Biên': { lat: 21.0367, lng: 105.895 },
    'Nam Từ Liêm': { lat: 21.0156, lng: 105.7562 },
    'Tây Hồ': { lat: 21.07, lng: 105.8235 },
    'Thanh Xuân': { lat: 20.9938, lng: 105.8114 },
};

export const emptyForm = () => ({
    gender: '', smoking: '', pets: '', cleanliness: 2, shared_meals: 2,
    sleep_start: '23:00', sleep_end: '01:00', wake_start: '06:00', wake_end: '08:00',
    district: '', area: null, radius_meters: 3000, moveIn: '', lease_months: 6,
    budgetMin: '2', budgetMax: '3',
});

export const formFromProfile = profile => {
    const form = emptyForm();
    if (!profile) return form;
    const stored = typeof profile.lifestyle_vector === 'string'
        ? JSON.parse(profile.lifestyle_vector)
        : profile.lifestyle_vector || {};
    for (const key of Object.keys(form)) {
        if (stored[key] !== undefined && stored[key] !== null) form[key] = stored[key];
    }
    form.district = stored.area?.label || '';
    form.moveIn = toViDate(stored.move_in);
    form.budgetMin = String(Number(profile.budget_min) / 1000000);
    form.budgetMax = String(Number(profile.budget_max) / 1000000);
    return form;
};

// Budgets are typed in millions and must reach the server as multiples of 1,000.
const vnd = text => Math.round(Number(String(text).replace(',', '.')) * 1000) * 1000;

export const profileError = form => {
    if (!form.gender) return 'Chọn giới tính.';
    if (!form.smoking || !form.pets) return 'Chọn điều kiện hút thuốc và thú cưng.';
    if (!form.district) return 'Chọn khu vực.';
    if (!(vnd(form.budgetMin) > 0 && vnd(form.budgetMax) > vnd(form.budgetMin))) {
        return 'Ngân sách tối đa phải lớn hơn ngân sách tối thiểu (đơn vị triệu đồng).';
    }
    if (!parseViDate(form.moveIn)) return 'Ngày chuyển vào nhập theo dạng ngày/tháng/năm.';
    return '';
};

export const profilePayload = form => {
    const { district, area, moveIn, budgetMin, budgetMax, ...habits } = form;
    // A place picked on the website's map is kept until another district is chosen.
    const place = area?.label === district ? area : { ...DISTRICTS[district], label: district };
    return {
        budget_min: vnd(budgetMin),
        budget_max: vnd(budgetMax),
        lifestyle_vector: { ...habits, schema_version: 2, area: place, move_in: parseViDate(moveIn) },
    };
};
