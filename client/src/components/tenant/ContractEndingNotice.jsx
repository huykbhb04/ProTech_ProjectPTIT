import { Link } from 'react-router-dom';
import { CalendarClock, Search, Calendar } from 'lucide-react';

const DAY = 24 * 60 * 60 * 1000;

// Whole days from today to a yyyy-mm-dd date, or null when the date is missing or invalid.
const daysUntil = (isoDate, today = new Date()) => {
    const [year, month, day] = String(isoDate || '').slice(0, 10).split('-').map(Number);
    if (!year || !month || !day) return null;
    const end = new Date(year, month - 1, day);
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.round((end - start) / DAY);
};

// A tenant may sign a contract for another room at any time. This nudges them when the current one is about to end.
const ContractEndingNotice = ({ endDate, windowDays = 60 }) => {
    const days = daysUntil(endDate);
    if (days === null || days < 0 || days > windowDays) return null;
    const when = days === 0 ? 'hôm nay' : `sau ${days} ngày`;
    const dateText = new Date(`${String(endDate).slice(0, 10)}T00:00:00`).toLocaleDateString('vi-VN');
    return (
        <section role="status" className="flex flex-col gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3 text-amber-900">
                <CalendarClock size={22} className="mt-0.5 shrink-0" />
                <div>
                    <p className="text-[15px] font-semibold">Hợp đồng hiện tại hết hạn {when} ({dateText})</p>
                    <p className="mt-0.5 text-[13px] text-amber-800">Muốn chuyển đi? Bạn vẫn có thể tìm phòng mới, đặt lịch xem và ký hợp đồng mới ngay trên hệ thống.</p>
                </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
                <Link to="/guest/discover" className="inline-flex items-center gap-2 rounded-lg bg-[#2563eb] px-4 py-2 text-[14px] font-semibold text-white transition-colors hover:bg-[#1d4ed8]">
                    <Search size={16} /> Tìm phòng mới
                </Link>
                <Link to="/tenant/bookings" className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-4 py-2 text-[14px] font-semibold text-amber-900 transition-colors hover:bg-amber-100">
                    <Calendar size={16} /> Lịch hẹn của tôi
                </Link>
            </div>
        </section>
    );
};

export default ContractEndingNotice;
