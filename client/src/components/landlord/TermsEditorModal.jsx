import React, { useState } from 'react';
import { Loader, Plus, Save, X } from 'lucide-react';
import { Modal } from '../contract/signingUi';

const INPUT = 'w-full rounded-lg border border-[#c3c6d7] bg-white px-3.5 py-2.5 text-sm text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20';

// Edits the terms of a draft contract. onSave rejects when the server refuses.
const TermsEditorModal = ({ sections, onSave, onClose }) => {
    const [terms, setTerms] = useState(() => sections.map(term => (
        typeof term === 'string' ? { heading: 'Điều khoản', body: term } : { ...term }
    )));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const update = (index, key, value) => setTerms(list => list.map((term, i) => (i === index ? { ...term, [key]: value } : term)));

    const save = async () => {
        try {
            setSaving(true);
            setError('');
            await onSave(terms);
        } catch (err) {
            setError(err.response?.data?.message || 'Có lỗi khi cập nhật điều khoản');
            setSaving(false);
        }
    };

    return (
        <Modal
            title="CHỈNH SỬA ĐIỀU KHOẢN"
            onClose={onClose}
            closeOnBackdrop={false}
            footer={(
                <>
                    {error && <p role="alert" className="mr-auto self-center text-sm text-[#ba1a1a]">{error}</p>}
                    <button type="button" data-close className="rounded-lg border border-[#c3c6d7] bg-white px-5 py-2.5 text-sm font-medium text-[#191b23] hover:bg-[#f3f3fe]">Hủy</button>
                    <button type="button" onClick={save} disabled={saving} className="flex items-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#004ac6] disabled:opacity-50">
                        {saving ? <Loader size={16} className="animate-spin" /> : <Save size={16} />} Lưu điều khoản
                    </button>
                </>
            )}
        >
            <div className="flex flex-col gap-4">
                <p className="text-sm text-[#434655]">Các đoạn dạng {'{{...}}'} được hệ thống tự điền thông tin khi hiển thị, bạn giữ nguyên nhé.</p>
                {terms.map((term, index) => (
                    <div key={index} className="flex items-start gap-3 rounded-lg bg-[#f3f3fe] p-4">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#dae2ff] text-xs font-semibold text-[#004ac6]">{index + 1}</span>
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                            <input aria-label={`Tiêu đề điều khoản ${index + 1}`} placeholder="Tiêu đề mục" className={`${INPUT} font-semibold`}
                                value={term.heading} onChange={e => update(index, 'heading', e.target.value)} />
                            <textarea aria-label={`Nội dung điều khoản ${index + 1}`} placeholder="Nội dung điều khoản" rows="3" className={INPUT}
                                value={term.body} onChange={e => update(index, 'body', e.target.value)} />
                        </div>
                        <button type="button" aria-label={`Xóa điều khoản ${index + 1}`} onClick={() => setTerms(list => list.filter((_, i) => i !== index))}
                            className="rounded-lg p-2 text-[#93000a] hover:bg-[#ffdad6]">
                            <X size={18} />
                        </button>
                    </div>
                ))}
                <button type="button" onClick={() => setTerms(list => [...list, { heading: '', body: '' }])}
                    className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#c3c6d7] py-3 text-sm font-medium text-[#434655] hover:border-[#2563eb] hover:text-[#2563eb]">
                    <Plus size={18} /> Thêm điều khoản
                </button>
            </div>
        </Modal>
    );
};

export default TermsEditorModal;
