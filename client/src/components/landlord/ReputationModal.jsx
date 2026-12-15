import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../ui/Modal';
import ReputationHistory from '../common/ReputationHistory';
import reputationService from '../../services/reputationService';

const ReputationModal = ({ onClose }) => {
    const [data, setData] = useState(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        reputationService.getMine().then(setData).catch(() => setFailed(true));
    }, []);

    const nextDate = data?.next_recovery_at
        ? new Date(String(data.next_recovery_at).replace(' ', 'T')).toLocaleDateString('vi-VN')
        : null;

    return (
        <Modal title="Lịch sử điểm uy tín" subtitle="Mọi lần cộng, trừ điểm của tài khoản bạn." size="lg" onClose={onClose}>
            {failed ? (
                <p className="text-sm text-red-600">Không tải được lịch sử điểm. Vui lòng thử lại.</p>
            ) : !data ? (
                <div className="flex justify-center py-10"><Loader2 className="animate-spin text-[#2563eb]" size={28} /></div>
            ) : (
                <div className="space-y-5">
                    <div className="rounded-lg bg-[#f3f3fe] px-4 py-3 text-sm text-[#434655]">
                        <p>Điểm hiện tại: <strong className="text-[#191b23]">{data.score}/100</strong></p>
                        <p className="mt-1">
                            {nextDate
                                ? `Nếu không vi phạm thêm, bạn được hồi ${data.recovery_points} điểm vào ${nextDate}.`
                                : data.score >= 100
                                    ? 'Điểm của bạn đang ở mức tối đa.'
                                    : `Cứ ${data.recovery_days} ngày không vi phạm bạn được hồi ${data.recovery_points} điểm. Việc hồi điểm tạm dừng khi còn khiếu nại chờ xử lý.`}
                        </p>
                    </div>
                    <ReputationHistory history={data.history} />
                </div>
            )}
        </Modal>
    );
};

export default ReputationModal;
