import { useEffect, useRef, useState } from 'react';
import { Bike, Loader2, ShieldCheck, UserRound, Users, X } from 'lucide-react';
import notificationService from '../../services/notificationService';

const FONT = { fontFamily: "'Be Vietnam Pro', sans-serif" };
const VEHICLE_LABEL = { motorbike: 'Xe máy', car: 'Ô tô', electric_motorbike: 'Xe máy điện', bicycle: 'Xe đạp' };
const ACTION = {
    add: { text: 'Thêm', cls: 'bg-green-100 text-green-700' },
    update: { text: 'Sửa', cls: 'bg-amber-100 text-amber-700' },
    remove: { text: 'Xóa', cls: 'bg-red-100 text-red-700' },
};
const ENTITY_NOUN = { member: 'thành viên', vehicle: 'phương tiện' };

const timeText = (iso) => (iso ? new Date(iso).toLocaleString('vi-VN') : '');

// Popup chủ trọ thấy khi bấm vào thông báo "Khách thuê cập nhật thông tin".
// Dữ liệu là bản chụp lúc người thuê lưu, nằm trong notifications.data.
const ResidentUpdateModal = ({ notiId, onClose }) => {
    const [noti, setNoti] = useState(null);
    const [error, setError] = useState(false);
    const dialogRef = useRef(null);

    useEffect(() => {
        let active = true;
        notificationService.getOne(notiId)
            .then((res) => { if (active) { if (res?.data?.kind === 'resident_update') setNoti(res); else setError(true); } })
            .catch(() => { if (active) setError(true); });
        return () => { active = false; };
    }, [notiId]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        dialogRef.current?.focus();
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    const d = noti?.data;

    return (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[#0c1a3a]/60 p-0 sm:items-center sm:p-6" style={FONT}
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="resident-update-title"
                className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none sm:rounded-2xl">
                <div className="flex items-start justify-between gap-4 border-b border-[#c3c6d7] px-6 py-5">
                    <div>
                        <h2 id="resident-update-title" className="text-xl font-bold text-[#191b23]">Khách thuê cập nhật thông tin</h2>
                        {d && <p className="mt-0.5 text-xs text-[#737686]">{timeText(d.updated_at)}</p>}
                    </div>
                    <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-2 text-[#737686] hover:bg-[#f3f3fe]"><X size={20} /></button>
                </div>

                {error ? (
                    <p className="px-6 py-16 text-center text-sm font-semibold text-[#ba1a1a]">Không tải được chi tiết thông báo này.</p>
                ) : !d ? (
                    <div className="flex h-56 items-center justify-center"><Loader2 className="animate-spin text-[#2563eb]" /></div>
                ) : (
                    <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
                        <p className="rounded-xl bg-[#f5f8ff] px-4 py-3 text-sm leading-relaxed text-[#191b23]">
                            Phòng <strong>{d.room_number}</strong> ({d.building_name}) của đại diện <strong>{d.representative.full_name}</strong> đã cập nhật thông tin khách thuê.
                            {d.representative.phone_number && <span className="text-[#434655]"> Liên hệ: {d.representative.phone_number}.</span>}
                        </p>

                        <section>
                            <h3 className="mb-2 text-sm font-bold text-[#191b23]">Thay đổi lần này</h3>
                            <ul className="divide-y divide-[#e2e8f0] rounded-xl border border-[#e2e8f0]">
                                {d.changes.map((c, i) => (
                                    <li key={i} className="flex items-start gap-3 px-4 py-3">
                                        <span className={`mt-0.5 shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${ACTION[c.action].cls}`}>{ACTION[c.action].text}</span>
                                        <div className="min-w-0 text-sm">
                                            <p className="font-semibold text-[#191b23]">{c.label}</p>
                                            <p className="text-xs text-[#737686]">
                                                {ENTITY_NOUN[c.entity]}{c.before ? ` · trước đó: ${c.before}` : ''}
                                            </p>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            {d.occupants_raised && (
                                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                                    Số người ở trong hợp đồng được nâng lên {d.occupants} người, phí dịch vụ sẽ tính theo số người này.
                                </p>
                            )}
                        </section>

                        <section>
                            <h3 className="mb-2 flex items-center justify-between text-sm font-bold text-[#191b23]">
                                <span className="flex items-center gap-2"><Users size={16} className="text-[#2563eb]" /> Thành viên hiện tại</span>
                                <span className="text-xs font-semibold text-[#434655]">{d.members.length + 1}/{d.limits.max_occupants} người</span>
                            </h3>
                            <ul className="space-y-2">
                                <li className="flex items-center gap-3 rounded-xl border border-[#dbe1ff] bg-[#f5f8ff] px-4 py-3">
                                    <ShieldCheck size={16} className="shrink-0 text-[#2563eb]" />
                                    <span className="min-w-0 truncate text-sm font-semibold text-[#191b23]">{d.representative.full_name}</span>
                                    <span className="ml-auto shrink-0 text-xs font-semibold text-[#2563eb]">Người đại diện</span>
                                </li>
                                {d.members.map((m) => (
                                    <li key={m.member_id} className="flex items-center gap-3 rounded-xl border border-[#e2e8f0] px-4 py-3">
                                        <UserRound size={16} className="shrink-0 text-[#737686]" />
                                        <div className="min-w-0 text-sm">
                                            <p className="truncate font-semibold text-[#191b23]">{m.full_name}{m.relationship ? ` · ${m.relationship}` : ''}</p>
                                            {(m.phone_number || m.id_number) && <p className="text-xs text-[#737686]">{[m.phone_number, m.id_number && `CCCD ${m.id_number}`].filter(Boolean).join(' · ')}</p>}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </section>

                        <section>
                            <h3 className="mb-2 flex items-center justify-between text-sm font-bold text-[#191b23]">
                                <span className="flex items-center gap-2"><Bike size={16} className="text-[#2563eb]" /> Phương tiện hiện tại</span>
                                <span className="text-xs font-semibold text-[#434655]">{d.vehicles.length}{d.limits.max_vehicles !== null ? `/${d.limits.max_vehicles}` : ''} phương tiện</span>
                            </h3>
                            {d.vehicles.length === 0 ? (
                                <p className="rounded-xl border border-dashed border-[#c3c6d7] px-4 py-4 text-center text-sm text-[#737686]">Chưa đăng ký phương tiện nào.</p>
                            ) : (
                                <ul className="space-y-2">
                                    {d.vehicles.map((v) => (
                                        <li key={v.vehicle_id} className="flex items-center justify-between gap-3 rounded-xl border border-[#e2e8f0] px-4 py-3 text-sm">
                                            <span className="font-semibold text-[#191b23]">{VEHICLE_LABEL[v.vehicle_type] || v.vehicle_type}</span>
                                            <span className="font-mono text-[#434655]">{v.license_plate || 'Không có biển'}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </div>
                )}

                <div className="flex justify-end border-t border-[#c3c6d7] bg-[#faf8ff] px-6 py-4">
                    <button type="button" onClick={onClose} className="rounded-lg bg-[#2563eb] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6]">Đã hiểu</button>
                </div>
            </div>
        </div>
    );
};

export default ResidentUpdateModal;
