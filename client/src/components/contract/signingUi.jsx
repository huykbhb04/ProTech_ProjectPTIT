import { maxVehiclesText, electricVehicleText } from '../../utils/vehicleRules';
// Shared pieces of the contract screens: tenant signing and the landlord's contract page.
import React, { useEffect, useRef } from 'react';
import { Check, FileText, Home, MapPin, PenLine, Upload, X } from 'lucide-react';
import SignaturePad from 'react-signature-canvas';
import { longDate, vnd } from '../../utils/contractText';

const LABEL = 'text-xs font-semibold uppercase text-[#434655]';

export const Card = ({ children, id }) => (
    <section id={id} className="scroll-mt-24 rounded-xl border border-[#c3c6d7] bg-white p-5 sm:p-6">{children}</section>
);

export const CardHeader = ({ mark, tone = 'bg-[#2563eb] text-white', title, action }) => (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${tone}`}>{mark}</span>
            <h2 className="text-xl font-bold text-[#191b23] sm:text-2xl">{title}</h2>
        </div>
        {action}
    </div>
);

export const InfoRow = ({ label, value, accent }) => (
    <div className="flex items-center justify-between gap-4 py-3">
        <span className={LABEL}>{label}</span>
        <span className={`text-right font-bold ${accent ? 'text-[#2563eb]' : 'text-[#191b23]'}`}>{value}</span>
    </div>
);

export const InfoBox = ({ label, value, wide }) => (
    <div className={`rounded-lg bg-[#f3f3fe] p-4 ${wide ? 'sm:col-span-2' : ''}`}>
        <p className="mb-1 text-xs font-semibold uppercase text-[#004ac6]">{label}</p>
        <p className="break-words font-semibold text-[#191b23]">{value}</p>
    </div>
);

export const StepActions = ({ onBack, onNext }) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button type="button" onClick={onBack} className="rounded-lg border border-[#c3c6d7] bg-white px-6 py-3.5 text-sm font-bold uppercase text-[#191b23] hover:bg-surface-low">
            ← Quay lại
        </button>
        <button type="button" onClick={onNext} className="rounded-lg bg-[#2563eb] px-6 py-3.5 text-sm font-bold uppercase text-white hover:bg-[#004ac6]">
            Tiếp theo →
        </button>
    </div>
);

export const PropertyCard = ({ contract }) => (
    <Card>
        <CardHeader mark="1" title="THÔNG TIN TÀI SẢN THUÊ" />
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InfoBox label="Tòa nhà" value={contract.building_name} />
            <InfoBox label="Phòng" value={`Phòng ${contract.room_number}`} />
        </div>
        <div className="flex items-center gap-3 rounded-lg bg-[#f3f3fe] p-4">
            <MapPin size={20} className="shrink-0 text-[#004ac6]" />
            <p className="text-sm text-[#191b23]">{contract.building_address || 'Chưa cập nhật địa chỉ'}</p>
        </div>
    </Card>
);

export const FinanceCard = ({ contract, endLabel = 'Ngày kết thúc' }) => {
    // A price the contract does not carry is left out rather than shown as a blank.
    const rows = [
        ['Giá thuê / tháng', contract.monthly_price && vnd(contract.monthly_price)],
        ['Tiền đặt cọc', contract.deposit_amount != null && vnd(contract.deposit_amount)],
        ['Điện / số', contract.electricity_price && vnd(contract.electricity_price)],
        ['Nước / khối', contract.water_price && vnd(contract.water_price)],
        // The service fee is per person per month, so the room pays it once for every person living there.
        ['Phí dịch vụ / người / tháng', contract.service_price && vnd(contract.service_price)],
        ['Số người ở', contract.service_price && contract.occupants && `${contract.occupants} người`],
        ['Tổng phí dịch vụ / tháng', contract.service_price && contract.occupants && vnd(contract.service_price * contract.occupants)],
        ['Số phương tiện tối đa', maxVehiclesText(contract.max_vehicles)],
        ['Xe điện', electricVehicleText(contract.allow_electric_vehicle)],
        ['Ngày bắt đầu', longDate(contract.start_date)],
        [endLabel, longDate(contract.end_date)],
    ].filter(([, value]) => value);

    return (
        <Card>
            <CardHeader mark={<Home size={18} />} tone="bg-[#bc4800] text-white" title="TÀI CHÍNH HỢP ĐỒNG" />
            <div className="divide-y divide-[#c3c6d7]/40">
                {rows.map(([label, value]) => <InfoRow key={label} label={label} value={value} />)}
            </div>
        </Card>
    );
};

// A native modal dialog gives the focus trap, Escape to close and focus return.
// Any button inside marked data-close closes it. Toasts stay underneath a modal
// dialog, so forms in here have to show their errors inline.
export const Modal = ({ title, onClose, footer, children, closeOnBackdrop = true }) => {
    const ref = useRef(null);

    useEffect(() => {
        if (!ref.current.open) ref.current.showModal();
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = ''; };
    }, []);

    return (
        <dialog
            ref={ref}
            aria-label={title}
            onClose={onClose}
            onClick={(e) => {
                if ((closeOnBackdrop && e.target === e.currentTarget) || e.target.closest('[data-close]')) ref.current.close();
            }}
            className="m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-3xl flex-col rounded-xl border border-[#c3c6d7] bg-white p-0 shadow-lg backdrop:bg-[#0c1a3a]/50 backdrop:backdrop-blur-sm open:flex"
        >
            <div className="flex items-center justify-between gap-3 border-b border-[#c3c6d7] px-4 py-4 sm:px-6">
                <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#dae2ff] text-[#004ac6]"><FileText size={18} /></span>
                    <h3 className="text-xl font-bold text-[#191b23] sm:text-2xl">{title}</h3>
                </div>
                <button type="button" data-close aria-label="Đóng" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#434655] hover:bg-[#f3f3fe]">
                    <X size={20} />
                </button>
            </div>
            <div className="overflow-y-auto overscroll-contain p-4 sm:p-6">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-3 border-t border-[#c3c6d7] px-4 py-4 sm:px-6">{footer}</div>}
        </dialog>
    );
};

// Terms arrive as "heading\nbody"; a one-line term is body only.
export const TermsModal = ({ terms, onClose }) => (
    <Modal
        title="CÁC ĐIỀU KHOẢN HỢP ĐỒNG"
        onClose={onClose}
        footer={(
            <button type="button" data-close className="rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#004ac6]">
                Đã hiểu &amp; Đóng
            </button>
        )}
    >
        <ol className="flex flex-col gap-4">
            {terms.map((term, i) => {
                const [first, ...rest] = String(term).split('\n');
                return (
                    <li key={i} className="flex items-start gap-3 rounded-lg bg-[#f3f3fe] p-4">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#dae2ff] text-xs font-semibold text-[#004ac6]">{i + 1}</span>
                        <div className="min-w-0">
                            {rest.length > 0 && <p className="text-sm font-semibold text-[#191b23]">{first}</p>}
                            <p className={`whitespace-pre-line text-sm leading-relaxed text-[#434655] ${rest.length > 0 ? 'mt-1' : ''}`}>
                                {rest.length > 0 ? rest.join('\n') : first}
                            </p>
                        </div>
                    </li>
                );
            })}
        </ol>
    </Modal>
);

export const ImageUploadBox = ({ label, preview, onChange, onRemove }) => (
    <div>
        <div className="mb-1.5 flex min-h-[24px] items-center justify-between gap-2">
            <p className={LABEL}>{label}</p>
            {preview && (
                <button type="button" onClick={onRemove} aria-label={`Xóa ảnh ${label.toLowerCase()}`}
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-[#93000a] hover:bg-[#ffdad6]">
                    Xóa ảnh
                </button>
            )}
        </div>
        <label className="relative flex h-40 cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed border-[#c3c6d7] bg-[#f3f3fe]/40 text-[#737686] focus-within:ring-2 focus-within:ring-[#2563eb] hover:border-[#2563eb]/60 hover:bg-[#f3f3fe]">
            {preview ? (
                <img src={preview} alt={label} className="absolute inset-0 h-full w-full object-cover" />
            ) : (
                <>
                    <Upload size={28} />
                    <span className={LABEL}>Tải ảnh lên</span>
                </>
            )}
            <input type="file" accept="image/*" aria-label={label} className="sr-only" onChange={onChange} />
        </label>
    </div>
);

export const CommitCheck = ({ checked, onChange, children }) => (
    <label className={`flex cursor-pointer items-start gap-3.5 rounded-xl border p-4 ${
        checked ? 'border-[#2563eb] bg-[#dbe1ff]/30' : 'border-[#c3c6d7] bg-white hover:bg-surface-low'
    }`}>
        <span className="relative mt-0.5 h-5 w-5 shrink-0">
            <input type="checkbox" checked={checked} onChange={onChange}
                className="peer h-5 w-5 cursor-pointer appearance-none rounded-full border border-[#737686] bg-white checked:border-[#2563eb] checked:bg-[#2563eb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]/40" />
            <Check size={12} strokeWidth={3} className="pointer-events-none absolute inset-0 m-auto hidden text-white peer-checked:block" />
        </span>
        <span className="text-sm font-medium text-[#191b23]">{children}</span>
    </label>
);

export const SignatureField = ({ title, padRef }) => (
    <div>
        <div className="mb-3 flex items-center gap-2">
            <PenLine size={18} className="text-[#2563eb]" />
            <h3 className={`${LABEL} tracking-wide`}>{title}</h3>
        </div>
        <div className="relative overflow-hidden rounded-xl border border-[#c3c6d7] bg-white">
            <span className="pointer-events-none absolute left-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg border border-[#c3c6d7]/60 bg-surface-low text-[#2563eb]">
                <PenLine size={18} />
            </span>
            <SignaturePad ref={padRef} penColor="#0c1a3a" canvasProps={{ className: 'block h-52 w-full cursor-crosshair touch-none', 'aria-label': title }} />
            <button type="button" onClick={() => padRef.current?.clear()}
                className="absolute bottom-3 right-3 rounded-lg bg-[#ffdad6] px-3.5 py-1.5 text-xs font-semibold uppercase text-[#93000a] hover:opacity-90">
                Xóa nháp
            </button>
        </div>
    </div>
);
