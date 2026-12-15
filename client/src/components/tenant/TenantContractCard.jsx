import { maxVehiclesText, electricVehicleText } from '../../utils/vehicleRules';
import React, { useEffect, useState } from 'react';
import { FileDown, Eye, Zap, Droplets, Building2, Wifi, X, Loader2, CalendarCheck, Package, Bike, Users } from 'lucide-react';
import { toast } from 'react-hot-toast';
import contractService from '../../services/contractService';
import ResidentsModal from './ResidentsModal';

const FONT = { fontFamily: "'Be Vietnam Pro', sans-serif" };

const STATUS_META = {
    signed_by_tenant: { label: 'Chờ chủ nhà ký', badge: 'bg-amber-100 text-amber-700', step: 0 },
    active: { label: 'Đang hiệu lực', badge: 'bg-green-100 text-green-700', step: 1 },
    expired: { label: 'Đã hết hạn', badge: 'bg-gray-200 text-gray-600', step: 2 },
    terminated: { label: 'Đã chấm dứt', badge: 'bg-red-100 text-red-700', step: 2 },
};

const CONDITION_META = {
    new: { label: 'Mới', badge: 'bg-green-100 text-green-700' },
    good: { label: 'Tốt', badge: 'bg-blue-100 text-blue-700' },
    fair: { label: 'Trung bình', badge: 'bg-amber-100 text-amber-700' },
    average: { label: 'Trung bình', badge: 'bg-amber-100 text-amber-700' },
    damaged: { label: 'Hư hỏng', badge: 'bg-red-100 text-red-700' },
};

const money = (n) => new Intl.NumberFormat('vi-VN').format(Number(n) || 0);
const dateVN = (d) => (d ? new Date(d).toLocaleDateString('vi-VN') : '—');
const hasValue = (v) => v !== null && v !== undefined && v !== '';

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const buildPrintHtml = (doc) => `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><title>${escapeHtml(doc.contract_code)}</title>
<style>
  body { font-family: 'Times New Roman', serif; font-size: 14px; line-height: 1.6; margin: 40px 56px; color: #111; }
  h2 { font-size: 15px; margin: 18px 0 4px; text-transform: uppercase; }
  .center { text-align: center; }
  p { margin: 0 0 6px; white-space: pre-line; }
  .sign { display: flex; justify-content: space-between; margin-top: 48px; text-align: center; }
  .sign div { width: 45%; }
  .sign img { max-height: 90px; max-width: 100%; }
  .sign .none { height: 90px; }
</style></head><body>
${doc.sections.map((s, i) => (i < 2
        ? `<div class="center"><strong>${escapeHtml(s.heading)}</strong><p>${escapeHtml(s.body)}</p></div>`
        : `<h2>${escapeHtml(s.heading)}</h2><p>${escapeHtml(s.body)}</p>`)).join('')}
<div class="sign">
  <div><strong>BÊN CHO THUÊ (Bên A)</strong><br/>${doc.landlord.signature ? `<img src="${doc.landlord.signature}" />` : '<div class="none"></div>'}<br/>${escapeHtml(doc.landlord.name)}</div>
  <div><strong>BÊN THUÊ (Bên B)</strong><br/>${doc.tenant.signature ? `<img src="${doc.tenant.signature}" />` : '<div class="none"></div>'}<br/>${escapeHtml(doc.tenant.name)}</div>
</div>
</body></html>`;

const InfoTile = ({ label, children, accent }) => (
    <div className="p-4 rounded-xl bg-[#f3f3fe]">
        <p className="text-xs font-semibold text-[#737686] mb-1">{label}</p>
        <p className={`text-base font-bold ${accent ? 'text-[#2563eb]' : 'text-[#191b23]'}`}>{children}</p>
    </div>
);

const FeeTile = ({ icon, label, value }) => {
    const Icon = icon;
    return (
        <div className="border border-[#c3c6d7] rounded-xl p-4 flex items-center gap-3">
            <Icon size={22} className="text-[#2563eb] shrink-0" />
            <div className="min-w-0">
                <p className="text-xs font-semibold text-[#737686]">{label}</p>
                <p className="text-sm font-bold text-[#191b23]">{value}</p>
            </div>
        </div>
    );
};

const Timeline = ({ step }) => {
    const labels = ['Ký hợp đồng', 'Đang thuê', 'Kết thúc'];
    // Dots are spread evenly; the filled part of the rail reaches the active dot.
    const fill = step <= 0 ? 0 : step === 1 ? 50 : 100;
    return (
        <div className="relative flex justify-between items-center px-4">
            <div className="absolute top-1/2 left-4 right-4 h-0.5 bg-[#c3c6d7] -translate-y-1/2" />
            <div className="absolute top-1/2 left-4 h-0.5 bg-[#2563eb] -translate-y-1/2" style={{ width: `calc((100% - 2rem) * ${fill / 100})` }} />
            {labels.map((label, i) => (
                <div key={label} className="relative z-10 flex flex-col items-center gap-2">
                    <div className={`w-4 h-4 rounded-full ${i <= step ? 'bg-[#2563eb] ring-4 ring-[#2563eb]/20' : 'bg-[#c3c6d7]'}`} />
                    <span className={`text-xs font-semibold ${i <= step ? 'text-[#191b23]' : 'text-[#737686]'}`}>{label}</span>
                </div>
            ))}
        </div>
    );
};

const DocumentModal = ({ doc, onClose }) => (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col" style={FONT}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#c3c6d7]">
                <div>
                    <p className="text-xs font-semibold text-[#737686]">Bản gốc hợp đồng</p>
                    <h3 className="text-lg font-bold text-[#191b23]">{doc.contract_code}</h3>
                </div>
                <button onClick={onClose} className="p-2 rounded-lg hover:bg-[#f3f3fe]" aria-label="Đóng"><X size={18} /></button>
            </div>
            <div className="overflow-y-auto px-8 py-6 space-y-4">
                {doc.sections.map((s, i) => (
                    <div key={i} className={i < 2 ? 'text-center' : ''}>
                        <h4 className={`font-bold text-[#191b23] ${i < 2 ? '' : 'uppercase text-sm'}`}>{s.heading}</h4>
                        <p className="text-sm text-[#434655] whitespace-pre-line leading-6">{s.body}</p>
                    </div>
                ))}
                <div className="grid grid-cols-2 gap-6 pt-6 text-center">
                    {[['BÊN CHO THUÊ (Bên A)', doc.landlord], ['BÊN THUÊ (Bên B)', doc.tenant]].map(([title, party]) => (
                        <div key={title}>
                            <p className="text-xs font-bold text-[#191b23]">{title}</p>
                            <div className="h-24 flex items-center justify-center">
                                {party.signature
                                    ? <img src={party.signature} alt="Chữ ký" className="max-h-24 max-w-full" />
                                    : <span className="text-xs italic text-[#737686]">Chưa ký</span>}
                            </div>
                            <p className="text-sm font-semibold text-[#191b23]">{party.name}</p>
                            {party.signed_at && <p className="text-xs text-[#737686]">{new Date(party.signed_at).toLocaleString('vi-VN')}</p>}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    </div>
);

const parseJson = (value, fallback) => {
    if (value === null || value === undefined || value === '') return fallback;
    if (typeof value !== 'string') return value;
    try { return JSON.parse(value); } catch { return fallback; }
};

const TenantContractCard = ({ contract, onResidentsSaved }) => {
    const [busy, setBusy] = useState(null); // 'pdf' | 'view' | null
    const [doc, setDoc] = useState(null);
    const [assets, setAssets] = useState([]);
    const [showResidents, setShowResidents] = useState(false);

    const contractId = contract.contract_id;
    useEffect(() => {
        let active = true;
        contractService.getRoomAssets(contractId)
            .then((data) => { if (active) setAssets(Array.isArray(data) ? data : []); })
            .catch(() => { if (active) setAssets([]); });
        return () => { active = false; };
    }, [contractId]);

    const meta = STATUS_META[contract.status] || { label: contract.status, badge: 'bg-gray-100 text-gray-600', step: 0 };
    const tenantName = contract.tenant_full_name || contract.tenant_name;

    const hasHandover = hasValue(contract.handover_electricity_index) || hasValue(contract.handover_water_index) || !!contract.handover_date;
    const commitmentData = parseJson(contract.service_commitments, {}) || {};
    const commitments = [
        ['Thời gian phản hồi bảo trì', commitmentData.maintenance_response_time],
        ['Trách nhiệm sửa chữa', commitmentData.repair_responsibility],
    ].filter(([, value]) => hasValue(value));
    const additionalServices = parseJson(contract.additional_services, []);
    const includedServices = (Array.isArray(additionalServices) ? additionalServices : []).filter((s) => s && s.included && s.name);

    const loadDocument = async (mode) => {
        try {
            setBusy(mode);
            return await contractService.getContractDocument(contract.contract_id);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không tải được nội dung hợp đồng.');
            return null;
        } finally {
            setBusy(null);
        }
    };

    const handleView = async () => {
        const data = await loadDocument('view');
        if (data) setDoc(data);
    };

    // Opens the printable contract; "Save as PDF" in the print dialog produces the file.
    const handlePdf = async () => {
        const data = await loadDocument('pdf');
        if (!data) return;
        const win = window.open('', '_blank');
        if (!win) {
            toast.error('Trình duyệt đã chặn cửa sổ in. Vui lòng cho phép pop-up.');
            return;
        }
        win.document.write(buildPrintHtml(data));
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 300);
    };

    return (
        <div className="bg-white border border-[#c3c6d7] rounded-2xl overflow-hidden shadow-sm" style={FONT}>
            {showResidents && <ResidentsModal contractId={contractId} onClose={() => setShowResidents(false)} onSaved={(res) => onResidentsSaved?.(res)} />}
            <div className="p-6 md:p-8 border-b border-[#c3c6d7] flex flex-col xl:flex-row xl:items-center justify-between gap-6">
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-3">
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${meta.badge}`}>{meta.label}</span>
                        <span className="text-[#737686] text-xs font-semibold">Mã: {contract.contract_code}</span>
                    </div>
                    <h3 className="text-xl font-bold text-[#191b23] mb-2">
                        Hợp đồng thuê phòng {contract.room_number}, {contract.building_name}
                    </h3>
                    <p className="text-sm text-[#434655]">{contract.building_address}</p>
                </div>

                <div className="xl:w-1/3 py-2"><Timeline step={meta.step} /></div>

                <div className="flex flex-row flex-wrap xl:flex-col gap-2 shrink-0">
                    <button onClick={handlePdf} disabled={!!busy}
                        className="flex items-center justify-center gap-2 px-6 py-2.5 bg-[#2563eb] text-white rounded-lg text-sm font-medium hover:bg-[#004ac6] transition-colors disabled:opacity-60">
                        {busy === 'pdf' ? <Loader2 size={18} className="animate-spin" /> : <FileDown size={18} />}Tải file PDF
                    </button>
                    <button onClick={handleView} disabled={!!busy}
                        className="flex items-center justify-center gap-2 px-6 py-2.5 border border-[#c3c6d7] text-[#434655] rounded-lg text-sm font-medium hover:bg-[#f3f3fe] transition-colors disabled:opacity-60">
                        {busy === 'view' ? <Loader2 size={18} className="animate-spin" /> : <Eye size={18} />}Xem bản gốc
                    </button>
                    {contract.status === 'active' && (
                        <button onClick={() => setShowResidents(true)}
                            className="flex items-center justify-center gap-2 px-6 py-2.5 border border-[#2563eb] text-[#2563eb] rounded-lg text-sm font-medium hover:bg-[#eff4ff] transition-colors">
                            <Users size={18} />Chỉnh sửa thông tin khách thuê
                        </button>
                    )}
                </div>
            </div>

            <div className="p-6 md:p-8">
                <h4 className="text-sm font-bold text-[#191b23] mb-6 uppercase tracking-wider">Thông tin chi tiết hợp đồng</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                    <InfoTile label="Bên cho thuê">{contract.landlord_name} (Chủ sở hữu)</InfoTile>
                    <InfoTile label="Bên thuê">{tenantName}</InfoTile>
                    <InfoTile label="Thời hạn thuê">{dateVN(contract.start_date)} - {dateVN(contract.end_date)}</InfoTile>
                    <InfoTile label="Giá thuê hàng tháng" accent>{money(contract.monthly_price)} VND / tháng</InfoTile>
                    <InfoTile label="Tiền đặt cọc">{money(contract.deposit_amount)} VND</InfoTile>
                    <InfoTile label="Ngày thanh toán định kỳ">Ngày {String(contract.payment_day || 5).padStart(2, '0')} hàng tháng</InfoTile>
                </div>

                <h4 className="text-sm font-bold text-[#191b23] mb-4 uppercase tracking-wider">Chi phí dịch vụ &amp; Điều khoản đi kèm</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <FeeTile icon={Zap} label="Tiền điện"
                        value={hasValue(contract.electricity_price) ? `${money(contract.electricity_price)} VND / kWh` : 'Chưa cấu hình'} />
                    <FeeTile icon={Droplets} label="Tiền nước"
                        value={hasValue(contract.water_price) ? `${money(contract.water_price)} VND / m³` : 'Chưa cấu hình'} />
                    <FeeTile icon={Package} label="Phí dịch vụ"
                        value={Number(contract.service_price) > 0 ? `${money(contract.service_price)} VND / người / tháng` : '--'} />
                    {Number(contract.service_price) > 0 && (
                        <FeeTile icon={Package} label={`Tổng phí dịch vụ (${contract.occupants || 1} người)`}
                            value={`${money(contract.service_price * (contract.occupants || 1))} VND / tháng`} />
                    )}
                    {maxVehiclesText(contract.max_vehicles) && (
                        <FeeTile icon={Bike} label="Phương tiện tối đa" value={`${maxVehiclesText(contract.max_vehicles)}${electricVehicleText(contract.allow_electric_vehicle) ? ` · ${electricVehicleText(contract.allow_electric_vehicle)}` : ''}`} />
                    )}
                    <FeeTile icon={Building2} label="Phí quản lý"
                        value={Number(contract.management_fee) > 0 ? `${money(contract.management_fee)} VND / tháng` : 'Miễn phí'} />
                    <FeeTile icon={Wifi} label="Internet & Truyền hình"
                        value={Number(contract.internet_fee) > 0 ? `${money(contract.internet_fee)} VND / tháng` : 'Không có'} />
                </div>

                {hasHandover && (
                    <>
                        <h4 className="text-sm font-bold text-[#191b23] mt-8 mb-4 uppercase tracking-wider">Thông tin bàn giao phòng</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <FeeTile icon={Zap} label="Chỉ số điện ban đầu"
                                value={hasValue(contract.handover_electricity_index) ? `${contract.handover_electricity_index} kWh` : 'Chưa ghi nhận'} />
                            <FeeTile icon={Droplets} label="Chỉ số nước ban đầu"
                                value={hasValue(contract.handover_water_index) ? `${contract.handover_water_index} m³` : 'Chưa ghi nhận'} />
                            <FeeTile icon={CalendarCheck} label="Ngày bàn giao"
                                value={contract.handover_date ? dateVN(contract.handover_date) : 'Chưa bàn giao'} />
                        </div>
                    </>
                )}

                {commitments.length > 0 && (
                    <>
                        <h4 className="text-sm font-bold text-[#191b23] mt-8 mb-4 uppercase tracking-wider">Cam kết dịch vụ</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {commitments.map(([label, value]) => <InfoTile key={label} label={label}>{value}</InfoTile>)}
                        </div>
                    </>
                )}

                {includedServices.length > 0 && (
                    <>
                        <h4 className="text-sm font-bold text-[#191b23] mt-8 mb-4 uppercase tracking-wider">Tiện ích đi kèm</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            {includedServices.map((service, i) => (
                                <FeeTile key={i} icon={Package} label={service.name}
                                    value={Number(service.price) > 0 ? `${money(service.price)} VND` : 'Miễn phí'} />
                            ))}
                        </div>
                    </>
                )}

                {assets.length > 0 && (
                    <>
                        <h4 className="text-sm font-bold text-[#191b23] mt-8 mb-4 uppercase tracking-wider">Tài sản bàn giao</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            {assets.map((asset) => {
                                const condition = CONDITION_META[asset.condition_status] || { label: asset.condition_status || '—', badge: 'bg-gray-100 text-gray-600' };
                                return (
                                    <div key={asset.asset_id} className="border border-[#c3c6d7] rounded-xl p-4 flex items-center justify-between gap-2">
                                        <span className="text-sm font-bold text-[#191b23] truncate">{asset.item_name}</span>
                                        <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold ${condition.badge}`}>{condition.label}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </>
                )}
            </div>

            {doc && <DocumentModal doc={doc} onClose={() => setDoc(null)} />}
        </div>
    );
};

export default TenantContractCard;
