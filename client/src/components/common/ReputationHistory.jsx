const SOURCE_LABELS = {
    complaint: 'Khiếu nại',
    report: 'Phản ánh tin đăng',
    dispute: 'Khiếu nại giải trình',
    verification: 'Xác minh',
    auto_recovery: 'Tự hồi điểm',
    admin_adjust: 'Admin điều chỉnh',
};

const formatTime = (value) => (value
    ? new Date(String(value).replace(' ', 'T')).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
    : '');

// Danh sách thay đổi điểm uy tín, mới nhất ở trên.
const ReputationHistory = ({ history }) => {
    if (!history?.length) {
        return <p className="rounded-lg bg-[#f3f3fe] px-4 py-6 text-center text-sm text-[#737686]">Chưa có thay đổi điểm nào.</p>;
    }
    return (
        <ul className="divide-y divide-[#e2e8f0] rounded-lg border border-[#e2e8f0]">
            {history.map((item) => (
                <li key={item.log_id} className="flex items-start justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#191b23]">{item.reason}</p>
                        <p className="text-xs text-[#737686]">{SOURCE_LABELS[item.source] || item.source} · {formatTime(item.created_at)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                        <p className={`text-sm font-bold ${item.change_points > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                            {item.change_points > 0 ? '+' : '−'}{Math.abs(item.change_points)}
                        </p>
                        <p className="text-xs text-[#737686]">còn {item.score_after}</p>
                    </div>
                </li>
            ))}
        </ul>
    );
};

export default ReputationHistory;
