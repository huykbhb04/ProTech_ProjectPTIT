import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import Modal from '../ui/Modal';
import tenantService from '../../services/tenantService';

// Lý do khiếu nại: mã khớp với server (complaintController.REASONS).
const COMPLAINT_REASONS = [
    { value: 'facility_quality', label: 'Cơ sở vật chất và chất lượng phòng' },
    { value: 'rent_costs', label: 'Tiền thuê, điện nước và chi phí' },
    { value: 'deposit_contract', label: 'Tiền đặt cọc và hợp đồng' },
    { value: 'security_privacy', label: 'An ninh và quyền riêng tư' },
    { value: 'hygiene_environment', label: 'Vệ sinh và môi trường sống' },
    { value: 'management_service', label: 'Dịch vụ và trách nhiệm quản lý' },
    { value: 'fire_safety', label: 'An toàn và phòng cháy chữa cháy' },
    { value: 'order_conduct', label: 'Trật tự và sinh hoạt' },
];

const MAX_EVIDENCE = 5;
const MAX_FILE_MB = 5;
const MAX_DESCRIPTION = 2000;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const ComplaintModal = ({ contractId, onClose }) => {
    const [reason, setReason] = useState('');
    const [description, setDescription] = useState('');
    const [evidence, setEvidence] = useState([]); // { id, url, uploading }
    const [submitting, setSubmitting] = useState(false);
    const [showError, setShowError] = useState(false);
    const fileInput = useRef(null);

    const uploading = evidence.some((item) => item.uploading);
    const busy = submitting || uploading;

    const handleFiles = async (event) => {
        const files = Array.from(event.target.files || []);
        event.target.value = '';
        const room = MAX_EVIDENCE - evidence.length;
        if (files.length > room) toast.error(`Chỉ đính kèm tối đa ${MAX_EVIDENCE} ảnh.`);

        for (const file of files.slice(0, Math.max(room, 0))) {
            if (!ALLOWED_TYPES.includes(file.type)) { toast.error(`"${file.name}" không phải ảnh JPG, PNG hoặc WebP.`); continue; }
            if (file.size > MAX_FILE_MB * 1024 * 1024) { toast.error(`"${file.name}" lớn hơn ${MAX_FILE_MB}MB.`); continue; }
            const id = `${Date.now()}-${Math.random()}`;
            setEvidence((prev) => [...prev, { id, url: URL.createObjectURL(file), uploading: true }]);
            try {
                const { url } = await tenantService.uploadEvidence(file);
                setEvidence((prev) => prev.map((item) => (item.id === id ? { ...item, url, uploading: false } : item)));
            } catch {
                setEvidence((prev) => prev.filter((item) => item.id !== id));
                toast.error(`Không tải được "${file.name}". Vui lòng thử lại.`);
            }
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setShowError(true);
        if (!reason || busy) return;
        setSubmitting(true);
        try {
            const res = await tenantService.submitComplaint({
                contract_id: contractId,
                reason,
                description: description.trim(),
                evidence_urls: evidence.map((item) => item.url),
            });
            toast.success(res.message || 'Đã gửi khiếu nại.');
            onClose();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không gửi được khiếu nại. Vui lòng thử lại.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal
            title="Khiếu nại chủ trọ"
            subtitle="Phản ánh vấn đề bạn gặp phải. Quản trị viên sẽ xem xét và phản hồi bạn."
            size="lg"
            onClose={onClose}
            busy={busy}
            footer={(
                <>
                    <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-[#c3c6d7] px-5 py-2.5 text-sm font-semibold text-[#434655] hover:bg-white">Hủy</button>
                    <button type="submit" form="complaint-form" disabled={busy}
                        className="flex items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6] disabled:opacity-60">
                        {submitting && <Loader2 size={16} className="animate-spin" />} Gửi khiếu nại
                    </button>
                </>
            )}
        >
            <form id="complaint-form" onSubmit={handleSubmit} className="space-y-6" noValidate>
                <fieldset>
                    <legend className="mb-2 text-xs font-semibold text-[#434655]">Lý do khiếu nại</legend>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup">
                        {COMPLAINT_REASONS.map((item) => {
                            const selected = reason === item.value;
                            return (
                                <label key={item.value}
                                    className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-3 text-sm transition-colors ${selected ? 'border-[#2563eb] bg-[#eff4ff] font-semibold text-[#004ac6]' : 'border-[#c3c6d7] text-[#191b23] hover:bg-[#faf8ff]'}`}>
                                    <input type="radio" name="complaint-reason" value={item.value} checked={selected} onChange={() => setReason(item.value)} className="h-4 w-4 shrink-0 accent-[#2563eb]" />
                                    {item.label}
                                </label>
                            );
                        })}
                    </div>
                    {showError && !reason && <p role="alert" className="mt-2 text-xs font-semibold text-red-600">Vui lòng chọn một lý do.</p>}
                </fieldset>

                <div>
                    <label htmlFor="complaint-description" className="mb-1 block text-xs font-semibold text-[#434655]">Mô tả thêm (không bắt buộc)</label>
                    <textarea id="complaint-description" rows={4} maxLength={MAX_DESCRIPTION} value={description} onChange={(e) => setDescription(e.target.value)}
                        placeholder="Mô tả cụ thể vấn đề, thời điểm xảy ra và điều bạn mong muốn được giải quyết."
                        className="w-full resize-none rounded-lg border border-[#c3c6d7] px-3.5 py-2.5 text-sm text-[#191b23] placeholder:text-[#9aa0b4] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
                    <p className="mt-1 text-right text-xs text-[#737686]">{description.length}/{MAX_DESCRIPTION}</p>
                </div>

                <div>
                    <p className="mb-2 text-xs font-semibold text-[#434655]">Bằng chứng (nếu có, tối đa {MAX_EVIDENCE} ảnh, mỗi ảnh dưới {MAX_FILE_MB}MB)</p>
                    <div className="flex flex-wrap gap-3">
                        {evidence.map((item) => (
                            <div key={item.id} className="relative h-20 w-20 overflow-hidden rounded-lg border border-[#c3c6d7] bg-[#f3f3fe]">
                                <img src={item.url} alt="Ảnh bằng chứng" className="h-full w-full object-cover" />
                                {item.uploading ? (
                                    <div className="absolute inset-0 flex items-center justify-center bg-white/70"><Loader2 size={20} className="animate-spin text-[#2563eb]" /></div>
                                ) : (
                                    <button type="button" aria-label="Xóa ảnh" onClick={() => setEvidence((prev) => prev.filter((e) => e.id !== item.id))}
                                        className="absolute right-1 top-1 rounded-full bg-[#191b23]/70 p-0.5 text-white hover:bg-[#191b23]"><X size={12} /></button>
                                )}
                            </div>
                        ))}
                        {evidence.length < MAX_EVIDENCE && (
                            <button type="button" onClick={() => fileInput.current?.click()}
                                className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-[#c3c6d7] text-xs font-semibold text-[#737686] hover:border-[#2563eb] hover:text-[#2563eb]">
                                <ImagePlus size={20} /> Tải ảnh
                            </button>
                        )}
                    </div>
                    <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={handleFiles} />
                </div>
            </form>
        </Modal>
    );
};

export default ComplaintModal;
