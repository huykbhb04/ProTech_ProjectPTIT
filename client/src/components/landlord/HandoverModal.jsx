import React, { useEffect, useState } from 'react';
import { Loader, Plus, Save, X } from 'lucide-react';
import contractService from '../../services/contractService';
import { vnd } from '../../utils/contractText';
import { Modal } from '../contract/signingUi';

const INPUT = 'w-full rounded-lg border border-[#c3c6d7] bg-white px-3.5 py-2.5 text-sm text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20';
const HEADING = 'text-sm font-bold uppercase text-[#191b23]';
const LABEL = 'mb-1.5 block text-xs font-semibold uppercase text-[#434655]';
const PRICE_LABELS = { electricity: ['Điện', '/kWh'], water: ['Nước', '/m³'], service: ['Phí dịch vụ', '/người/tháng'] };
const CONDITIONS = { new: 'Mới', good: 'Tốt' };
const COMMITMENT_FIELDS = [
    ['maintenance_response_time', 'Thời gian phản hồi bảo trì'],
    ['repair_responsibility', 'Trách nhiệm sửa chữa'],
    ['cleaning_frequency', 'Tần suất vệ sinh'],
];

// Meter readings, extra services and service commitments recorded when the room is handed over.
const HandoverModal = ({ contractId, onClose, onSaved }) => {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [electricityIndex, setElectricityIndex] = useState('');
    const [waterIndex, setWaterIndex] = useState('');
    const [prices, setPrices] = useState([]);
    const [assets, setAssets] = useState([]);
    const [services, setServices] = useState([
        { id: 1, name: 'Wifi', price: 100000, unit: 'tháng', included: true },
        { id: 2, name: 'Rác', price: 50000, unit: 'tháng', included: false },
        { id: 3, name: 'Bảo vệ', price: 0, unit: 'tháng', included: true },
    ]);
    const [commitments, setCommitments] = useState({
        maintenance_response_time: '24 giờ',
        repair_responsibility: 'Chủ nhà chịu trách nhiệm sửa chữa hư hỏng do hao mòn tự nhiên',
        cleaning_frequency: 'Vệ sinh hành lang 2 lần/tuần',
        other: [],
    });

    useEffect(() => {
        Promise.all([contractService.getUtilityConfigs(contractId), contractService.getRoomAssets(contractId)])
            .then(([configs, roomAssets]) => { setPrices(configs); setAssets(roomAssets); })
            .catch(() => setError('Không tải được giá và tài sản của phòng.'))
            .finally(() => setLoading(false));
    }, [contractId]);

    const updateService = (id, key, value) => setServices(list => list.map(item => (item.id === id ? { ...item, [key]: value } : item)));
    const addService = () => setServices(list => [...list, { id: Date.now(), name: '', price: 0, unit: 'tháng', included: true }]);
    const updateOther = (other) => setCommitments(current => ({ ...current, other }));

    const save = async () => {
        if (electricityIndex === '' || waterIndex === '') { setError('Vui lòng nhập chỉ số điện và nước.'); return; }
        if (services.some(item => item.included && !item.name.trim())) { setError('Vui lòng đặt tên cho dịch vụ đã chọn, hoặc xóa dòng đó.'); return; }
        // Bills list services by name, so two with the same name would collapse into one.
        const names = services.filter(item => item.included).map(item => item.name.trim().toLowerCase());
        if (new Set(names).size !== names.length) { setError('Tên dịch vụ bị trùng.'); return; }

        try {
            setSaving(true);
            setError('');
            await contractService.saveHandoverInfo(contractId, {
                electricity_index: parseInt(electricityIndex, 10),
                water_index: parseInt(waterIndex, 10),
                service_commitments: commitments,
                additional_services: services
                    .filter(item => item.name.trim())
                    .map(({ name, price, unit, included }) => ({ name: name.trim(), price, unit, included })),
            });
            onSaved();
        } catch (err) {
            setError(err.response?.data?.message || 'Có lỗi khi lưu thông tin bàn giao');
            setSaving(false);
        }
    };

    return (
        <Modal
            title="THÔNG TIN BÀN GIAO"
            onClose={onClose}
            closeOnBackdrop={false}
            footer={(
                <>
                    {error && <p role="alert" className="mr-auto self-center text-sm text-[#ba1a1a]">{error}</p>}
                    <button type="button" data-close className="rounded-lg border border-[#c3c6d7] bg-white px-5 py-2.5 text-sm font-medium text-[#191b23] hover:bg-[#f3f3fe]">Hủy</button>
                    <button type="button" onClick={save} disabled={saving || loading} className="flex items-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#004ac6] disabled:opacity-50">
                        {saving ? <Loader size={16} className="animate-spin" /> : <Save size={16} />} Lưu thông tin bàn giao
                    </button>
                </>
            )}
        >
            {loading ? (
                <Loader size={32} className="mx-auto my-8 animate-spin text-[#2563eb]" />
            ) : (
                <div className="flex flex-col gap-6">
                    <section>
                        <h4 className={`${HEADING} mb-3`}>Chỉ số điện nước ban đầu</h4>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="handover_electricity" className={LABEL}>Chỉ số điện (kWh) *</label>
                                <input id="handover_electricity" type="number" min="0" placeholder="Ví dụ: 1000" className={INPUT}
                                    value={electricityIndex} onChange={e => setElectricityIndex(e.target.value)} />
                            </div>
                            <div>
                                <label htmlFor="handover_water" className={LABEL}>Chỉ số nước (m³) *</label>
                                <input id="handover_water" type="number" min="0" placeholder="Ví dụ: 200" className={INPUT}
                                    value={waterIndex} onChange={e => setWaterIndex(e.target.value)} />
                            </div>
                        </div>
                    </section>

                    {prices.length > 0 && (
                        <section>
                            <h4 className={`${HEADING} mb-3`}>Giá điện, nước, dịch vụ</h4>
                            <ul className="flex flex-col gap-2">
                                {prices.map(config => {
                                    const [kind, unit] = PRICE_LABELS[config.type] || [config.type, ''];
                                    return (
                                        <li key={config.config_id} className="flex items-center justify-between gap-4 rounded-lg bg-[#f3f3fe] px-4 py-3 text-sm">
                                            <span className="font-semibold text-[#191b23]">
                                                {config.name}
                                                {config.name !== kind && <span className="ml-2 font-normal text-[#434655]">({kind})</span>}
                                            </span>
                                            <span className="font-bold text-[#2563eb]">{vnd(config.price)}{unit}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    )}

                    <section>
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <h4 className={HEADING}>Dịch vụ bổ sung</h4>
                            <button type="button" onClick={addService} className="flex items-center gap-1.5 rounded-lg border border-[#2563eb] px-3 py-1.5 text-sm font-medium text-[#2563eb] hover:bg-[#dbe1ff]/40">
                                <Plus size={16} /> Thêm dịch vụ
                            </button>
                        </div>
                        <ul className="flex flex-col gap-2">
                            {services.map((service, index) => (
                                <li key={service.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-[#f3f3fe] p-3">
                                    <input type="checkbox" aria-label={`Tính phí ${service.name || `dịch vụ ${index + 1}`}`} checked={service.included}
                                        onChange={e => updateService(service.id, 'included', e.target.checked)} className="h-5 w-5 accent-[#2563eb]" />
                                    <input aria-label="Tên dịch vụ" placeholder="Tên dịch vụ" className={`${INPUT} min-w-[140px] flex-1 !w-auto font-semibold`}
                                        value={service.name} onChange={e => updateService(service.id, 'name', e.target.value)} />
                                    <input type="number" min="0" aria-label="Giá mỗi tháng" className={`${INPUT} !w-32 text-right`}
                                        value={service.price} onChange={e => updateService(service.id, 'price', parseInt(e.target.value, 10) || 0)} />
                                    <span className="text-sm text-[#434655]">đ/{service.unit}</span>
                                    <button type="button" aria-label={`Xóa ${service.name || `dịch vụ ${index + 1}`}`}
                                        onClick={() => setServices(list => list.filter(item => item.id !== service.id))}
                                        className="rounded-lg p-2 text-[#93000a] hover:bg-[#ffdad6]">
                                        <X size={16} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>

                    {assets.length > 0 && (
                        <section>
                            <h4 className={`${HEADING} mb-3`}>Tài sản trong phòng</h4>
                            <ul className="flex flex-col gap-2">
                                {assets.map(asset => (
                                    <li key={asset.asset_id} className="flex items-center justify-between gap-4 rounded-lg bg-[#f3f3fe] px-4 py-3 text-sm">
                                        <span className="font-medium text-[#191b23]">{asset.item_name}</span>
                                        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#394668]">{CONDITIONS[asset.condition_status] || 'Hư hỏng'}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    <section>
                        <h4 className={`${HEADING} mb-3`}>Cam kết dịch vụ</h4>
                        <div className="flex flex-col gap-4">
                            {COMMITMENT_FIELDS.map(([key, label]) => (
                                <div key={key}>
                                    <label htmlFor={key} className={LABEL}>{label}</label>
                                    <input id={key} className={INPUT} value={commitments[key]}
                                        onChange={e => setCommitments(current => ({ ...current, [key]: e.target.value }))} />
                                </div>
                            ))}
                            <div className="flex flex-col gap-2">
                                <p className={LABEL}>Cam kết khác</p>
                                {commitments.other.map((text, index) => (
                                    <div key={index} className="flex gap-2">
                                        <input aria-label={`Cam kết khác ${index + 1}`} placeholder="Nhập cam kết..." className={INPUT} value={text}
                                            onChange={e => updateOther(commitments.other.map((item, i) => (i === index ? e.target.value : item)))} />
                                        <button type="button" aria-label={`Xóa cam kết ${index + 1}`} onClick={() => updateOther(commitments.other.filter((_, i) => i !== index))}
                                            className="rounded-lg p-2 text-[#93000a] hover:bg-[#ffdad6]">
                                            <X size={16} />
                                        </button>
                                    </div>
                                ))}
                                <button type="button" onClick={() => updateOther([...commitments.other, ''])} className="self-start text-sm font-medium text-[#2563eb] hover:underline">
                                    + Thêm cam kết
                                </button>
                            </div>
                        </div>
                    </section>
                </div>
            )}
        </Modal>
    );
};

export default HandoverModal;
