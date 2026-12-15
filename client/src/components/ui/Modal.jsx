import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

// Popup chung: nền mờ, đóng bằng Esc / bấm ra ngoài / nút X, giữ focus trong hộp thoại.
const Modal = ({ title, subtitle, onClose, busy = false, footer, children, size = 'md' }) => {
    const ref = useRef(null);

    // Giữ onClose/busy trong ref để hiệu ứng chỉ chạy một lần khi mở: nếu phụ thuộc vào chúng,
    // mỗi lần component cha render lại (mỗi phím gõ) focus sẽ bị kéo về hộp thoại.
    const latest = useRef({ onClose, busy });
    useEffect(() => { latest.current = { onClose, busy }; });

    useEffect(() => {
        const previous = document.activeElement;
        if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape' && !latest.current.busy) latest.current.onClose(); };
        document.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
    }, []);

    const width = size === 'sm' ? 'max-w-sm' : size === 'lg' ? 'max-w-2xl' : 'max-w-md';

    return (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[#0c1a3a]/60 p-0 sm:items-center sm:p-6"
            style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
            onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
            <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
                className={`flex max-h-[92vh] w-full ${width} flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none sm:rounded-2xl`}>
                <div className="flex items-start justify-between gap-4 border-b border-[#c3c6d7] px-6 py-5">
                    <div>
                        <h2 className="text-xl font-bold text-[#191b23]">{title}</h2>
                        {subtitle && <p className="mt-0.5 text-sm text-[#434655]">{subtitle}</p>}
                    </div>
                    <button type="button" onClick={onClose} disabled={busy} aria-label="Đóng" className="rounded-lg p-2 text-[#737686] hover:bg-[#f3f3fe]"><X size={20} /></button>
                </div>
                <div className="flex-1 overflow-y-auto px-6 py-6">{children}</div>
                {footer && <div className="flex flex-col-reverse gap-3 border-t border-[#c3c6d7] bg-[#faf8ff] px-6 py-4 sm:flex-row sm:justify-end">{footer}</div>}
            </div>
        </div>
    );
};

export default Modal;
