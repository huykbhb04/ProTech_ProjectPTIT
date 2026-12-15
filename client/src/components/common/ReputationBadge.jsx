import { ShieldCheck } from 'lucide-react';

// Màu theo ngưỡng của hệ thống: dưới 50 bị chặn đăng tin mới.
const tone = (score) => {
    if (score >= 80) return 'bg-emerald-50 text-emerald-700';
    if (score >= 50) return 'bg-amber-50 text-amber-700';
    return 'bg-red-50 text-red-700';
};

const ReputationBadge = ({ score, className = '' }) => {
    if (score === undefined || score === null || Number.isNaN(Number(score))) return null;
    const value = Number(score);
    return (
        <span title="Điểm uy tín của chủ trọ" className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold ${tone(value)} ${className}`}>
            <ShieldCheck size={13} /> Uy tín {value}/100
        </span>
    );
};

export default ReputationBadge;
