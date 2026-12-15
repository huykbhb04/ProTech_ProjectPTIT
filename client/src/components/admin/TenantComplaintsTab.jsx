import { useCallback, useEffect, useState } from 'react';
import { Calendar, Loader2, MessageSquareWarning, PhoneCall } from 'lucide-react';
import { toast } from 'react-hot-toast';
import reportService from '../../services/reportService';
import Modal from '../ui/Modal';

const STATUS = {
    pending: { label: 'Chờ xử lý', cls: 'border-amber-200 bg-amber-50 text-amber-700' },
    resolved: { label: 'Đã xử lý', cls: 'border-green-200 bg-green-50 text-green-700' },
    dismissed: { label: 'Không chấp nhận', cls: 'border-slate-200 bg-slate-50 text-slate-600' },
};

// Khớp với SEVERITIES ở server (complaintController).
const SEVERITIES = [
    { value: 'minor', label: 'Nhẹ', points: 5, hint: 'Sai sót nhỏ, dễ khắc phục' },
    { value: 'moderate', label: 'Trung bình', points: 10, hint: 'Ảnh hưởng rõ đến người thuê' },
    { value: 'serious', label: 'Nghiêm trọng', points: 20, hint: 'Vi phạm hợp đồng hoặc gây thiệt hại' },
    { value: 'critical', label: 'Rất nghiêm trọng', points: 30, hint: 'Đe dọa an toàn, lừa đảo, vi phạm nhiều lần' },
];

const formatTime = (value) => (value
    ? new Date(value).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
    : '');

const TenantComplaintsTab = ({ onLoaded }) => {
    const [complaints, setComplaints] = useState([]);
    const [loading, setLoading] = useState(true);
    const [decision, setDecision] = useState(null); // { complaint, status }
    const [notes, setNotes] = useState('');
    const [severity, setSeverity] = useState('');
    const [saving, setSaving] = useState(false);
    const [image, setImage] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const data = await reportService.adminGetTenantComplaints();
            setComplaints(data);
            onLoaded?.(data.length);
        } catch {
            toast.error('Không tải được danh sách khiếu nại từ người thuê.');
        } finally {
            setLoading(false);
        }
    }, [onLoaded]);

    useEffect(() => { load(); }, [load]);

    const confirm = async () => {
        if (decision.status === 'resolved' && !severity) {
            toast.error('Vui lòng chọn mức độ nghiêm trọng.');
            return;
        }
        setSaving(true);
        try {
            const result = await reportService.adminResolveTenantComplaint(decision.complaint.complaint_id, { status: decision.status, severity: decision.status === 'resolved' ? severity : undefined, admin_notes: notes });
            toast.success(result.message || 'Đã cập nhật khiếu nại.');
            setDecision(null);
            load();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không cập nhật được khiếu nại.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center rounded-2xl border border-[#c3c6d7] bg-white py-20">
                <Loader2 className="animate-spin text-[#2563eb]" size={40} />
            </div>
        );
    }

    if (!complaints.length) {
        return (
            <div className="space-y-3 rounded-2xl border border-[#c3c6d7] bg-white py-20 text-center text-gray-400">
                <MessageSquareWarning size={48} className="mx-auto text-indigo-500 opacity-35" />
                <p className="font-bold">Chưa có khiếu nại nào từ người thuê.</p>
            </div>
        );
    }

    return (
        <>
            <div className="space-y-4">
                {complaints.map((item) => {
                    const status = STATUS[item.status] || STATUS.pending;
                    return (
                        <article key={item.complaint_id} className="space-y-4 rounded-2xl border border-[#c3c6d7] bg-white p-5">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono text-xs text-gray-500">#KN-{item.complaint_id}</span>
                                        <span className="rounded bg-[#eff4ff] px-2 py-0.5 text-xs font-semibold text-[#004ac6]">{item.reason_label}</span>
                                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${status.cls}`}>{status.label}</span>
                                    </div>
                                    <p className="flex items-center gap-1 text-xs text-gray-400"><Calendar size={12} /> {formatTime(item.created_at)}</p>
                                </div>
                                {item.status === 'pending' && (
                                    <div className="flex gap-2">
                                        <button type="button" onClick={() => { setDecision({ complaint: item, status: 'resolved' }); setNotes(''); setSeverity(''); }}
                                            className="rounded-lg bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700 hover:bg-green-100">Duyệt và trừ điểm</button>
                                        <button type="button" onClick={() => { setDecision({ complaint: item, status: 'dismissed' }); setNotes(''); setSeverity(''); }}
                                            className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-100">Không chấp nhận</button>
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
                                <div>
                                    <p className="text-xs font-semibold text-[#434655]">Người thuê</p>
                                    <p className="font-semibold text-[#191b23]">{item.tenant_name}</p>
                                    {item.tenant_phone && (
                                        <a href={`tel:${item.tenant_phone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563eb] hover:underline"><PhoneCall size={11} /> {item.tenant_phone}</a>
                                    )}
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-[#434655]">Chủ trọ bị khiếu nại</p>
                                    <p className="font-semibold text-[#191b23]">{item.landlord_name}{item.landlord_reputation != null && <span className="ml-2 text-xs font-medium text-gray-500">Điểm uy tín: {item.landlord_reputation}/100</span>}</p>
                                    {item.landlord_phone && (
                                        <a href={`tel:${item.landlord_phone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563eb] hover:underline"><PhoneCall size={11} /> {item.landlord_phone}</a>
                                    )}
                                    {item.building_name && <p className="text-xs text-gray-500">{item.building_name}{item.room_number ? ` · Phòng ${item.room_number}` : ''}</p>}
                                </div>
                            </div>

                            <div>
                                <p className="text-xs font-semibold text-[#434655]">Mô tả</p>
                                <p className="whitespace-pre-line text-sm text-[#191b23]">{item.description || 'Người thuê không mô tả thêm.'}</p>
                            </div>

                            {item.evidence_urls.length > 0 && (
                                <div>
                                    <p className="mb-1.5 text-xs font-semibold text-[#434655]">Bằng chứng</p>
                                    <div className="flex flex-wrap gap-2">
                                        {item.evidence_urls.map((url) => (
                                            <button key={url} type="button" onClick={() => setImage(url)} className="h-16 w-16 overflow-hidden rounded-lg border border-[#c3c6d7] hover:opacity-85">
                                                <img src={url} alt="Bằng chứng" className="h-full w-full object-cover" />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {item.status === 'resolved' && item.severity_label && (
                                <p className="text-sm font-semibold text-red-700">Mức {item.severity_label.toLowerCase()}: đã trừ {item.penalty_points} điểm uy tín của chủ trọ.</p>
                            )}

                            {item.status !== 'pending' && item.admin_notes && (
                                <div className="rounded-lg bg-[#f3f3fe] px-3.5 py-2.5 text-sm">
                                    <p className="text-xs font-semibold text-[#434655]">Ghi chú của quản trị viên</p>
                                    <p className="text-[#191b23]">{item.admin_notes}</p>
                                </div>
                            )}
                        </article>
                    );
                })}
            </div>

            {decision && (
                <Modal
                    title={decision.status === 'resolved' ? 'Duyệt khiếu nại và trừ điểm uy tín' : 'Không chấp nhận khiếu nại'}
                    subtitle={decision.status === 'resolved' ? 'Chủ trọ bị trừ điểm uy tín theo mức độ. Người thuê và chủ trọ đều nhận thông báo.' : 'Ghi chú này được gửi đến người thuê qua thông báo.'}
                    onClose={() => setDecision(null)}
                    busy={saving}
                    footer={(
                        <>
                            <button type="button" onClick={() => setDecision(null)} disabled={saving} className="rounded-lg border border-[#c3c6d7] px-5 py-2.5 text-sm font-semibold text-[#434655] hover:bg-white">Hủy</button>
                            <button type="button" onClick={confirm} disabled={saving} className="flex items-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6] disabled:opacity-60">
                                {saving && <Loader2 size={16} className="animate-spin" />} Xác nhận
                            </button>
                        </>
                    )}
                >
                    {decision.status === 'resolved' && (
                        <fieldset className="mb-5">
                            <legend className="mb-2 text-xs font-semibold text-[#434655]">Mức độ nghiêm trọng của vi phạm</legend>
                            <div className="space-y-2" role="radiogroup">
                                {SEVERITIES.map((item) => (
                                    <label key={item.value} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm ${severity === item.value ? 'border-[#2563eb] bg-[#eff4ff]' : 'border-[#c3c6d7] hover:bg-[#faf8ff]'}`}>
                                        <input type="radio" name="complaint-severity" value={item.value} checked={severity === item.value} onChange={() => setSeverity(item.value)} className="h-4 w-4 accent-[#2563eb]" />
                                        <span className="flex-1"><span className="font-semibold text-[#191b23]">{item.label}</span><span className="block text-xs text-gray-500">{item.hint}</span></span>
                                        <span className="font-bold text-red-600">−{item.points}</span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    )}
                    <label htmlFor="complaint-notes" className="mb-1 block text-xs font-semibold text-[#434655]">Ghi chú xử lý (không bắt buộc)</label>
                    <textarea id="complaint-notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)}
                        placeholder="Ví dụ: Đã liên hệ chủ trọ và yêu cầu sửa chữa trong 3 ngày."
                        className="w-full resize-none rounded-lg border border-[#c3c6d7] px-3.5 py-2.5 text-sm focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
                </Modal>
            )}

            {image && (
                <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/90 p-4" role="dialog" aria-label="Xem ảnh bằng chứng" onClick={() => setImage(null)}>
                    <img src={image} alt="Bằng chứng" className="max-h-[85vh] max-w-[90vw] rounded-xl object-contain" onClick={(e) => e.stopPropagation()} />
                </div>
            )}
        </>
    );
};

export default TenantComplaintsTab;
