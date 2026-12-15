import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import Modal from '../ui/Modal';
import ReputationHistory from '../common/ReputationHistory';
import reputationService from '../../services/reputationService';

const ReputationAdjustModal = ({ user, onClose, onChanged }) => {
    const [data, setData] = useState(null);
    const [mode, setMode] = useState('add'); // add = hồi điểm, subtract = trừ điểm
    const [points, setPoints] = useState('');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    const load = useCallback(() => {
        reputationService.adminGet(user.user_id).then(setData).catch(() => toast.error('Không tải được điểm uy tín.'));
    }, [user.user_id]);

    useEffect(() => { load(); }, [load]);

    const submit = async (event) => {
        event.preventDefault();
        const amount = Number(points);
        if (!Number.isInteger(amount) || amount <= 0 || amount > 50) { toast.error('Số điểm phải là số nguyên từ 1 đến 50.'); return; }
        if (reason.trim().length < 3) { toast.error('Vui lòng ghi lý do điều chỉnh.'); return; }
        setSaving(true);
        try {
            const res = await reputationService.adminAdjust(user.user_id, { change: mode === 'add' ? amount : -amount, reason: reason.trim() });
            toast.success(`Đã điều chỉnh, điểm hiện tại ${res.scoreAfter}/100.`);
            setPoints(''); setReason('');
            load();
            onChanged?.();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không điều chỉnh được điểm uy tín.');
        } finally {
            setSaving(false);
        }
    };

    const nextDate = data?.next_recovery_at ? new Date(String(data.next_recovery_at).replace(' ', 'T')).toLocaleDateString('vi-VN') : null;

    return (
        <Modal title={`Điểm uy tín: ${user.full_name}`} subtitle={data ? `Hiện tại ${data.score}/100${nextDate ? `, tự hồi +5 điểm vào ${nextDate} nếu không vi phạm thêm` : ''}` : 'Đang tải...'} size="lg" onClose={onClose} busy={saving}>
            <div className="space-y-6">
                <form onSubmit={submit} className="space-y-4 rounded-lg border border-[#c3c6d7] p-4">
                    <div className="flex gap-2" role="radiogroup" aria-label="Loại điều chỉnh">
                        {[['add', 'Hồi điểm'], ['subtract', 'Trừ điểm']].map(([value, label]) => (
                            <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
                                className={`rounded-lg border px-4 py-2 text-sm font-semibold ${mode === value ? (value === 'add' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-red-600 bg-red-600 text-white') : 'border-[#c3c6d7] text-[#434655] hover:bg-[#faf8ff]'}`}>
                                {label}
                            </button>
                        ))}
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[120px_1fr]">
                        <div>
                            <label htmlFor="rep-points" className="mb-1 block text-xs font-semibold text-[#434655]">Số điểm (1–50)</label>
                            <input id="rep-points" type="number" min="1" max="50" value={points} onChange={(e) => setPoints(e.target.value)}
                                className="w-full rounded-lg border border-[#c3c6d7] px-3 py-2 text-sm focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
                        </div>
                        <div>
                            <label htmlFor="rep-reason" className="mb-1 block text-xs font-semibold text-[#434655]">Lý do (gửi cho chủ trọ)</label>
                            <input id="rep-reason" type="text" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ví dụ: Đã khắc phục vi phạm theo yêu cầu"
                                className="w-full rounded-lg border border-[#c3c6d7] px-3 py-2 text-sm focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
                        </div>
                    </div>
                    <button type="submit" disabled={saving} className="flex items-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6] disabled:opacity-60">
                        {saving && <Loader2 size={16} className="animate-spin" />} Áp dụng
                    </button>
                </form>

                <div>
                    <h4 className="mb-2 text-sm font-semibold text-[#191b23]">Lịch sử</h4>
                    {data ? <ReputationHistory history={data.history} /> : <div className="flex justify-center py-6"><Loader2 className="animate-spin text-[#2563eb]" size={24} /></div>}
                </div>
            </div>
        </Modal>
    );
};

export default ReputationAdjustModal;
