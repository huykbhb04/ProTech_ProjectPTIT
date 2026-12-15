import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Bike, Car, Loader2, Plus, ShieldCheck, Trash2, UserRound, Users, X, Zap } from 'lucide-react';
import residentService from '../../services/residentService';

const VEHICLE_OPTIONS = [
    { value: 'motorbike', label: 'Xe máy', icon: Bike, needsPlate: true },
    { value: 'car', label: 'Ô tô', icon: Car, needsPlate: true },
    { value: 'electric_motorbike', label: 'Xe máy điện', icon: Zap, needsPlate: true, electric: true },
    { value: 'bicycle', label: 'Xe đạp', icon: Bike, needsPlate: false },
];

const FONT = { fontFamily: "'Be Vietnam Pro', sans-serif" };
const FIELD = 'w-full rounded-lg border border-[#c3c6d7] bg-white px-3 py-2.5 text-sm text-[#191b23] placeholder:text-[#9aa0b4] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 disabled:bg-[#f3f3fe] disabled:text-[#737686]';
const LABEL = 'mb-1 block text-xs font-semibold text-[#434655]';

let keySeed = 0;
const withKey = (item) => ({ ...item, _key: item.member_id ? `m${item.member_id}` : item.vehicle_id ? `v${item.vehicle_id}` : `n${keySeed += 1}` });
const clean = (list, fields) => list.map((item) => Object.fromEntries(fields.map((f) => [f, item[f] ?? ''])));
const MEMBER_FIELDS = ['member_id', 'full_name', 'phone_number', 'id_number', 'relationship'];
const VEHICLE_FIELDS = ['vehicle_id', 'vehicle_type', 'license_plate'];

// Popup "Thông tin khách thuê": người đại diện (người ký hợp đồng) luôn là người đầu tiên,
// các thành viên và phương tiện còn lại thêm/sửa/xóa được trong giới hạn của phòng.
const ResidentsModal = ({ contractId, onClose, onSaved }) => {
    const [data, setData] = useState(null);
    const [members, setMembers] = useState([]);
    const [vehicles, setVehicles] = useState([]);
    const [initial, setInitial] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [showErrors, setShowErrors] = useState(false);
    const dialogRef = useRef(null);

    useEffect(() => {
        let active = true;
        residentService.get(contractId)
            .then((res) => {
                if (!active) return;
                const m = res.members.map(withKey);
                const v = res.vehicles.map(withKey);
                setData(res); setMembers(m); setVehicles(v);
                setInitial(JSON.stringify([clean(m, MEMBER_FIELDS), clean(v, VEHICLE_FIELDS)]));
            })
            .catch((err) => { toast.error(err.response?.data?.message || 'Không tải được thông tin khách thuê.'); onClose(); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [contractId, onClose]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose(); };
        document.addEventListener('keydown', onKey);
        dialogRef.current?.focus();
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose, saving]);

    const limits = data?.limits;
    const dirty = initial !== '' && initial !== JSON.stringify([clean(members, MEMBER_FIELDS), clean(vehicles, VEHICLE_FIELDS)]);
    const headcount = members.length + 1;
    const canAddMember = limits && headcount < limits.max_occupants;
    const canAddVehicle = limits && (limits.max_vehicles === null || vehicles.length < limits.max_vehicles);
    const existingElectric = useMemo(() => new Set((data?.vehicles || []).filter((v) => v.vehicle_type === 'electric_motorbike').map((v) => v.vehicle_id)), [data]);

    const memberError = (m) => (m.full_name.trim().length < 2 ? 'Nhập họ tên' : null);
    const vehicleError = (v) => {
        const type = VEHICLE_OPTIONS.find((o) => o.value === v.vehicle_type);
        if (!type) return 'Chọn loại xe';
        if (type.needsPlate && !String(v.license_plate || '').trim()) return 'Nhập biển kiểm soát';
        return null;
    };
    const hasError = members.some(memberError) || vehicles.some(vehicleError);

    const patch = (setter) => (key, changes) => setter((list) => list.map((item) => (item._key === key ? { ...item, ...changes } : item)));
    const patchMember = patch(setMembers);
    const patchVehicle = patch(setVehicles);

    const handleSave = async () => {
        setShowErrors(true);
        if (hasError) { toast.error('Vui lòng điền đủ thông tin còn thiếu.'); return; }
        setSaving(true);
        try {
            const res = await residentService.save(contractId, {
                members: members.map(({ member_id, full_name, phone_number, id_number, relationship }) => ({ member_id, full_name, phone_number, id_number, relationship })),
                vehicles: vehicles.map(({ vehicle_id, vehicle_type, license_plate }) => ({ vehicle_id, vehicle_type, license_plate })),
            });
            toast.success(res.message);
            onSaved?.(res);
            onClose();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không lưu được thông tin khách thuê.');
        } finally {
            setSaving(false);
        }
    };

    const rep = data?.representative;

    return (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[#0c1a3a]/60 p-0 sm:items-center sm:p-6" style={FONT}
            onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}>
            <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="residents-title"
                className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none sm:rounded-2xl">
                <div className="flex items-start justify-between gap-4 border-b border-[#c3c6d7] px-6 py-5">
                    <div>
                        <h2 id="residents-title" className="text-xl font-bold text-[#191b23]">Thông tin khách thuê</h2>
                        {data && <p className="mt-0.5 text-sm text-[#434655]">Phòng {data.contract.room_number} - {data.contract.building_name}</p>}
                    </div>
                    <button type="button" onClick={onClose} disabled={saving} aria-label="Đóng" className="rounded-lg p-2 text-[#737686] hover:bg-[#f3f3fe]"><X size={20} /></button>
                </div>

                {loading || !data ? (
                    <div className="flex h-64 items-center justify-center"><Loader2 className="animate-spin text-[#2563eb]" /></div>
                ) : (
                    <div className="flex-1 space-y-8 overflow-y-auto px-6 py-6">
                        <section>
                            <div className="mb-3 flex items-center justify-between">
                                <h3 className="flex items-center gap-2 text-base font-bold text-[#191b23]"><Users size={18} className="text-[#2563eb]" /> Thành viên trong phòng</h3>
                                <span className={`rounded-full px-3 py-1 text-xs font-bold ${canAddMember ? 'bg-[#eff4ff] text-[#2563eb]' : 'bg-amber-100 text-amber-700'}`}>{headcount}/{limits.max_occupants} người</span>
                            </div>

                            <div className="mb-3 flex items-center gap-3 rounded-xl border border-[#dbe1ff] bg-[#f5f8ff] p-4">
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#2563eb] text-white"><ShieldCheck size={18} /></span>
                                <div className="min-w-0">
                                    <p className="truncate font-semibold text-[#191b23]">{rep.full_name}</p>
                                    <p className="text-xs text-[#434655]">Người đại diện, đứng tên hợp đồng{rep.phone_number ? ` · ${rep.phone_number}` : ''}</p>
                                </div>
                            </div>

                            <div className="space-y-3">
                                {members.map((m, index) => (
                                    <div key={m._key} className="rounded-xl border border-[#c3c6d7] p-4">
                                        <div className="mb-3 flex items-center justify-between">
                                            <p className="flex items-center gap-2 text-sm font-semibold text-[#191b23]"><UserRound size={16} className="text-[#737686]" /> Thành viên {index + 2}</p>
                                            <button type="button" onClick={() => setMembers((list) => list.filter((x) => x._key !== m._key))}
                                                aria-label={`Xóa thành viên ${index + 2}`} className="rounded-lg p-1.5 text-[#ba1a1a] hover:bg-red-50"><Trash2 size={16} /></button>
                                        </div>
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                            <div>
                                                <label className={LABEL}>Họ và tên <span className="text-[#ba1a1a]">*</span></label>
                                                <input className={FIELD} value={m.full_name} placeholder="Nguyễn Văn A" onChange={(e) => patchMember(m._key, { full_name: e.target.value })} />
                                                {showErrors && memberError(m) && <p className="mt-1 text-xs text-[#ba1a1a]">{memberError(m)}</p>}
                                            </div>
                                            <div>
                                                <label className={LABEL}>Quan hệ với người đại diện</label>
                                                <input className={FIELD} value={m.relationship || ''} placeholder="Bạn, anh/chị/em, vợ/chồng..." onChange={(e) => patchMember(m._key, { relationship: e.target.value })} />
                                            </div>
                                            <div>
                                                <label className={LABEL}>Số điện thoại</label>
                                                <input className={FIELD} inputMode="tel" value={m.phone_number || ''} placeholder="09xx xxx xxx" onChange={(e) => patchMember(m._key, { phone_number: e.target.value })} />
                                            </div>
                                            <div>
                                                <label className={LABEL}>Số CCCD</label>
                                                <input className={FIELD} inputMode="numeric" value={m.id_number || ''} placeholder="12 chữ số" onChange={(e) => patchMember(m._key, { id_number: e.target.value })} />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <button type="button" disabled={!canAddMember} onClick={() => setMembers((list) => [...list, withKey({ full_name: '', phone_number: '', id_number: '', relationship: '' })])}
                                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#2563eb] py-3 text-sm font-semibold text-[#2563eb] transition-colors hover:bg-[#eff4ff] disabled:cursor-not-allowed disabled:border-[#c3c6d7] disabled:text-[#9aa0b4] disabled:hover:bg-transparent">
                                <Plus size={16} /> Thêm thành viên
                            </button>
                            {!canAddMember && <p className="mt-2 text-xs text-amber-700">Phòng đã đủ {limits.max_occupants}/{limits.max_occupants} người, không thêm được nữa.</p>}
                        </section>

                        <section>
                            <div className="mb-3 flex items-center justify-between">
                                <h3 className="flex items-center gap-2 text-base font-bold text-[#191b23]"><Bike size={18} className="text-[#2563eb]" /> Phương tiện</h3>
                                <span className={`rounded-full px-3 py-1 text-xs font-bold ${canAddVehicle ? 'bg-[#eff4ff] text-[#2563eb]' : 'bg-amber-100 text-amber-700'}`}>
                                    {vehicles.length}{limits.max_vehicles !== null ? `/${limits.max_vehicles}` : ''} phương tiện
                                </span>
                            </div>
                            <p className="mb-3 text-xs text-[#434655]">
                                {limits.max_vehicles !== null ? `Phòng cho để tối đa ${limits.max_vehicles} phương tiện (gồm cả xe đạp). ` : 'Chủ trọ chưa giới hạn số phương tiện. '}
                                {limits.allow_electric_vehicle ? 'Được để xe máy điện.' : 'Phòng không cho để xe máy điện.'}
                            </p>

                            <div className="space-y-3">
                                {vehicles.map((v, index) => {
                                    const type = VEHICLE_OPTIONS.find((o) => o.value === v.vehicle_type);
                                    return (
                                        <div key={v._key} className="rounded-xl border border-[#c3c6d7] p-4">
                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
                                                <div>
                                                    <label className={LABEL}>Loại xe</label>
                                                    <select className={FIELD} value={v.vehicle_type || ''}
                                                        onChange={(e) => patchVehicle(v._key, { vehicle_type: e.target.value, license_plate: e.target.value === 'bicycle' ? '' : v.license_plate })}>
                                                        <option value="" disabled>Chọn loại xe</option>
                                                        {VEHICLE_OPTIONS.map((o) => (
                                                            <option key={o.value} value={o.value} disabled={o.electric && !limits.allow_electric_vehicle && !existingElectric.has(v.vehicle_id)}>
                                                                {o.label}{o.electric && !limits.allow_electric_vehicle && !existingElectric.has(v.vehicle_id) ? ' (phòng không cho phép)' : ''}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className={LABEL}>Biển kiểm soát {type?.needsPlate && <span className="text-[#ba1a1a]">*</span>}</label>
                                                    <input className={FIELD} disabled={!type?.needsPlate} value={type?.needsPlate ? (v.license_plate || '') : ''}
                                                        placeholder={type && !type.needsPlate ? 'Xe đạp không cần biển' : '29A1-123.45'}
                                                        onChange={(e) => patchVehicle(v._key, { license_plate: e.target.value.toUpperCase() })} />
                                                </div>
                                                <button type="button" onClick={() => setVehicles((list) => list.filter((x) => x._key !== v._key))}
                                                    aria-label={`Xóa phương tiện ${index + 1}`} className="mt-5 hidden rounded-lg p-2 text-[#ba1a1a] hover:bg-red-50 sm:block"><Trash2 size={16} /></button>
                                            </div>
                                            {showErrors && vehicleError(v) && <p className="mt-2 text-xs text-[#ba1a1a]">{vehicleError(v)}</p>}
                                            <button type="button" onClick={() => setVehicles((list) => list.filter((x) => x._key !== v._key))}
                                                className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#ba1a1a] sm:hidden"><Trash2 size={14} /> Xóa phương tiện</button>
                                        </div>
                                    );
                                })}
                            </div>

                            <button type="button" disabled={!canAddVehicle} onClick={() => setVehicles((list) => [...list, withKey({ vehicle_type: '', license_plate: '' })])}
                                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#2563eb] py-3 text-sm font-semibold text-[#2563eb] transition-colors hover:bg-[#eff4ff] disabled:cursor-not-allowed disabled:border-[#c3c6d7] disabled:text-[#9aa0b4] disabled:hover:bg-transparent">
                                <Plus size={16} /> Thêm phương tiện
                            </button>
                            {!canAddVehicle && <p className="mt-2 text-xs text-amber-700">Đã đủ {limits.max_vehicles}/{limits.max_vehicles} phương tiện theo quy định của phòng.</p>}
                        </section>
                    </div>
                )}

                <div className="flex flex-col-reverse gap-3 border-t border-[#c3c6d7] bg-[#faf8ff] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-[#434655]">{dirty ? 'Chủ trọ sẽ nhận được thông báo khi bạn lưu.' : 'Chưa có thay đổi nào.'}</p>
                    <div className="flex gap-3">
                        <button type="button" onClick={onClose} disabled={saving} className="flex-1 rounded-lg border border-[#c3c6d7] px-5 py-2.5 text-sm font-semibold text-[#434655] hover:bg-white sm:flex-none">Đóng</button>
                        <button type="button" onClick={handleSave} disabled={!dirty || saving || loading}
                            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none">
                            {saving && <Loader2 size={16} className="animate-spin" />} Lưu thay đổi
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ResidentsModal;
