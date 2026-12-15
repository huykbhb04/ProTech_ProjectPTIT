import { maxVehiclesText, electricVehicleText } from '../../utils/vehicleRules';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    ArrowLeft, Bell, Circle, CircleCheck, Eye, FileText, Image as ImageIcon, Loader,
    PenLine, Pencil, ShieldCheck, TriangleAlert, Upload, User, ZoomIn,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import contractService from '../../services/contractService';
import { contractTerms, longDate, vnd } from '../../utils/contractText';
import {
    Card, CardHeader, CommitCheck, FinanceCard, ImageUploadBox, InfoBox, InfoRow,
    Modal, PropertyCard, SignatureField, TermsModal,
} from '../../components/contract/signingUi';
import HandoverModal from '../../components/landlord/HandoverModal';
import TermsEditorModal from '../../components/landlord/TermsEditorModal';

const STATUS = {
    draft: ['Bản nháp', 'bg-[#f3f3fe] text-[#394668]'],
    signed_by_tenant: ['Chờ bạn ký', 'bg-[#ffdbcd] text-[#7d2d00]'],
    active: ['Đang hoạt động', 'bg-emerald-100 text-emerald-800'],
    expired: ['Hết hạn', 'bg-[#e1e2ed] text-[#434655]'],
    terminated: ['Đã hủy', 'bg-[#ffdad6] text-[#93000a]'],
    cancelled: ['Đã từ chối', 'bg-[#ffdad6] text-[#93000a]'],
};

const SECONDARY = 'inline-flex items-center justify-center gap-2 rounded-lg border border-[#c3c6d7] bg-[#f3f3fe] px-4 py-2.5 text-sm font-medium text-[#004ac6] hover:bg-[#dae2ff]/60';

const parseJson = (value, fallback) => {
    if (typeof value !== 'string') return value || fallback;
    try { return JSON.parse(value) || fallback; } catch { return fallback; }
};

const SignerRow = ({ name, signedAt }) => (
    <div className="flex items-center gap-3 py-2">
        {signedAt ? <CircleCheck size={20} className="shrink-0 text-emerald-600" /> : <Circle size={20} className="shrink-0 text-[#c3c6d7]" />}
        <div>
            <p className="text-sm font-bold text-[#191b23]">{name}</p>
            <p className="text-xs text-[#434655]">{signedAt ? new Date(signedAt).toLocaleString('vi-VN') : 'Chưa ký'}</p>
        </div>
    </div>
);

const LandlordContractDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const signaturePadRef = useRef(null);
    const [contract, setContract] = useState(null);
    const [loading, setLoading] = useState(true);
    const [popup, setPopup] = useState(null); // 'terms' | 'edit-terms' | 'handover'
    const [zoomImage, setZoomImage] = useState(null);
    const [cccd, setCccd] = useState({ front: null, back: null });
    const [isUploadingCCCD, setIsUploadingCCCD] = useState(false);
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [isSigning, setIsSigning] = useState(false);

    const fetchContract = useCallback(async () => {
        try {
            const data = await contractService.getContractDetail(id);
            setContract({
                ...data,
                // Stored as longtext JSON, so the API returns both as raw strings.
                contract_content: parseJson(data.contract_content, {}),
                additional_services: parseJson(data.additional_services, []),
            });
        } catch (error) {
            console.error('Error fetching contract:', error);
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => { fetchContract(); }, [fetchContract]);

    const handleSaveTerms = async (sections) => {
        await contractService.updateDraft(id, {
            start_date: contract.start_date?.slice(0, 10),
            end_date: contract.end_date?.slice(0, 10),
            monthly_price: Number(contract.monthly_price),
            deposit_amount: Number(contract.deposit_amount),
            template_key: contract.template_key || null,
            contract_content: { ...contract.contract_content, sections },
        });
        setPopup(null);
        toast.success('Đã cập nhật điều khoản hợp đồng thành công!');
        await fetchContract();
    };

    const selectCccd = (side) => (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        if (!file.type.startsWith('image/')) { toast.error('Vui lòng chọn file ảnh'); return; }
        if (file.size > 5 * 1024 * 1024) { toast.error('Kích thước ảnh không được vượt quá 5MB'); return; }
        setCccd(current => ({ ...current, [side]: { file, preview: URL.createObjectURL(file) } }));
    };
    const removeCccd = (side) => () => setCccd(current => ({ ...current, [side]: null }));

    const handleUploadCccd = async () => {
        try {
            setIsUploadingCCCD(true);
            const result = await contractService.uploadLandlordCCCD(id, cccd.front.file, cccd.back.file);
            toast.success(result.message || 'Đã lưu ảnh CCCD thành công!');
            await fetchContract();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Có lỗi khi upload CCCD');
        } finally {
            setIsUploadingCCCD(false);
        }
    };

    const handleSign = async () => {
        if (signaturePadRef.current?.isEmpty()) {
            toast.error('Vui lòng ký tên bằng chuột hoặc màn hình cảm ứng');
            return;
        }
        try {
            setIsSigning(true);
            await contractService.saveLandlordSignature(id, signaturePadRef.current.toDataURL('image/png'));
            await contractService.landlordSign(id);
            toast.success('Bạn đã ký hợp đồng thành công! Hợp đồng đã được kích hoạt.');
            await fetchContract();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Có lỗi khi ký hợp đồng');
        } finally {
            setIsSigning(false);
        }
    };

    if (loading) {
        return (
            <div className="flex min-h-screen items-center justify-center">
                <Loader size={40} className="animate-spin text-[#2563eb]" />
            </div>
        );
    }

    if (!contract) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
                <TriangleAlert size={48} className="text-[#bc4800]" />
                <h2 className="text-2xl font-bold text-[#191b23]">Không tìm thấy hợp đồng</h2>
                <button onClick={() => navigate('/landlord/contracts')} className="rounded-lg bg-[#2563eb] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#004ac6]">
                    Quay lại danh sách
                </button>
            </div>
        );
    }

    const isDraft = contract.status === 'draft';
    const isSignedByTenant = contract.status === 'signed_by_tenant';
    const hasHandoverInfo = contract.handover_electricity_index != null && contract.handover_water_index != null;
    const canSign = isSignedByTenant && hasHandoverInfo && acceptedTerms;
    const [statusLabel, statusTone] = STATUS[contract.status] || [contract.status, 'bg-[#f3f3fe] text-[#394668]'];
    const tenantName = contract.tenant_full_name || contract.tenant_name;
    const months = contract.start_date && contract.end_date
        ? Math.round((new Date(contract.end_date) - new Date(contract.start_date)) / (1000 * 60 * 60 * 24 * 30))
        : null;
    const sections = contract.contract_content.sections || contract.contract_content.terms || [];
    const terms = contractTerms(contract, {
        info: { full_name: tenantName, id_number: contract.tenant_id_number, dob: contract.tenant_dob, address: contract.tenant_address },
        startDate: contract.start_date,
        endDate: contract.end_date,
        today: new Date().toLocaleDateString('en-CA'),
    });
    const services = Array.isArray(contract.additional_services) ? contract.additional_services.filter(item => item.included) : [];
    const tenantPhotos = [['Mặt trước', contract.tenant_cccd_front_url], ['Mặt sau', contract.tenant_cccd_back_url]].filter(([, url]) => url);

    return (
        <div className="min-h-full bg-surface">
            <div className="mx-auto max-w-[1280px] px-4 py-6 md:px-8 md:py-8">
                <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button type="button" onClick={() => navigate('/landlord/contracts')} aria-label="Quay lại danh sách"
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#c3c6d7] bg-white text-[#191b23] hover:bg-surface-low">
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-[#004ac6]">Quản lý hợp đồng</p>
                            <h1 className="text-2xl font-semibold text-[#191b23] sm:text-3xl">Chi tiết hợp đồng</h1>
                        </div>
                    </div>
                    <span className={`rounded-full px-4 py-2 text-xs font-bold uppercase ${statusTone}`}>{statusLabel}</span>
                </header>

                {isSignedByTenant && (
                    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#ffb596] bg-[#ffdbcd]/40 p-4">
                        <div className="flex items-center gap-3">
                            <Bell size={20} className="shrink-0 text-[#bc4800]" />
                            <div>
                                <p className="text-sm font-bold text-[#7d2d00]">Người thuê đã ký hợp đồng, đang chờ bạn xác nhận</p>
                                <p className="text-sm text-[#7d2d00]">Hoàn tất thông tin bàn giao, sau đó ký để kích hoạt hợp đồng.</p>
                            </div>
                        </div>
                        <a href="#signing-section" className="rounded-lg bg-[#004ac6] px-4 py-2 text-sm font-bold text-white hover:bg-[#003ea8]">Ký ngay</a>
                    </div>
                )}

                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-6">
                    <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
                        <PropertyCard contract={contract} />

                        <Card>
                            <CardHeader mark={<User size={18} />} title="BÊN THUÊ (BÊN B)" />
                            {tenantName ? (
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <InfoBox label="Họ và tên" value={tenantName} />
                                    <InfoBox label="Số CCCD" value={contract.tenant_id_number || 'Chưa cập nhật'} />
                                    <InfoBox label="Ngày sinh" value={longDate(contract.tenant_dob) || 'Chưa cập nhật'} />
                                    <InfoBox label="Email" value={contract.tenant_email || 'Chưa cập nhật'} />
                                    <InfoBox label="Địa chỉ thường trú" value={contract.tenant_address || 'Chưa cập nhật'} wide />
                                </div>
                            ) : (
                                <p className="text-sm text-[#434655]">Chưa có người thuê nhận hợp đồng này.</p>
                            )}
                            {tenantPhotos.length > 0 && (
                                <div className="mt-6 border-t border-[#c3c6d7]/40 pt-4">
                                    <h3 className="mb-3 text-sm font-bold uppercase text-[#191b23]">CCCD người thuê</h3>
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        {tenantPhotos.map(([label, url]) => (
                                            <figure key={label}>
                                                <button type="button" onClick={() => setZoomImage({ label, url })} aria-label={`Phóng to CCCD ${label.toLowerCase()}`}
                                                    className="group relative block w-full overflow-hidden rounded-xl border border-[#c3c6d7]">
                                                    <img src={url} alt={`CCCD ${label.toLowerCase()}`} className="h-44 w-full object-cover" />
                                                    <span className="absolute inset-0 flex items-center justify-center bg-[#0c1a3a]/50 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                                                        <ZoomIn size={28} className="text-white" />
                                                    </span>
                                                </button>
                                                <figcaption className="mt-1 text-center text-xs font-semibold uppercase text-[#434655]">{label}</figcaption>
                                            </figure>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </Card>

                        <FinanceCard contract={contract} />

                        <Card>
                            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                                <div className="flex items-start gap-3">
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#dae2ff] text-[#004ac6]"><FileText size={18} /></span>
                                    <div>
                                        <h2 className="text-xl font-bold text-[#191b23] sm:text-2xl">ĐIỀU KHOẢN HỢP ĐỒNG</h2>
                                        <p className="mt-1 text-sm text-[#434655]">
                                            {isDraft ? 'Bản nháp, bạn còn chỉnh sửa được điều khoản.' : 'Không thể chỉnh sửa điều khoản sau khi người thuê đã ký.'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-col gap-2 sm:items-end">
                                    {terms.length > 0 && (
                                        <button type="button" onClick={() => setPopup('terms')} className={SECONDARY}>
                                            <Eye size={18} className="shrink-0" /> Xem chi tiết điều khoản hợp đồng
                                        </button>
                                    )}
                                    {isDraft && (
                                        <button type="button" onClick={() => setPopup('edit-terms')} className={SECONDARY}>
                                            <Pencil size={16} className="shrink-0" /> Chỉnh sửa điều khoản
                                        </button>
                                    )}
                                </div>
                            </div>
                        </Card>

                        {(isSignedByTenant || hasHandoverInfo) && (
                            <Card>
                                <CardHeader
                                    mark={<FileText size={18} />}
                                    title="THÔNG TIN BÀN GIAO"
                                    action={!hasHandoverInfo && (
                                        <button type="button" onClick={() => setPopup('handover')} className="rounded-lg bg-[#2563eb] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#004ac6]">
                                            Điền thông tin
                                        </button>
                                    )}
                                />
                                {hasHandoverInfo ? (
                                    <>
                                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                            <InfoBox label="Chỉ số điện" value={`${contract.handover_electricity_index} kWh`} />
                                            <InfoBox label="Chỉ số nước" value={`${contract.handover_water_index} m³`} />
                                        </div>
                                        {services.length > 0 && (
                                            <div className="mt-4 divide-y divide-[#c3c6d7]/40">
                                                {services.map(item => <InfoRow key={item.name} label={item.name} value={`${vnd(item.price)}/${item.unit || 'tháng'}`} />)}
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <p className="flex items-center gap-2 rounded-lg bg-[#ffdbcd]/40 p-4 text-sm font-medium text-[#7d2d00]">
                                        <TriangleAlert size={18} className="shrink-0" /> Vui lòng điền thông tin bàn giao trước khi ký hợp đồng.
                                    </p>
                                )}
                            </Card>
                        )}

                        {isSignedByTenant && !contract.landlord_cccd_front_url && (
                            <Card>
                                <CardHeader mark={<ImageIcon size={18} />} title="ẢNH CCCD CỦA BẠN" />
                                <p className="mb-4 text-sm italic text-[#434655]">Không bắt buộc. Nếu gửi, cần đủ cả hai mặt.</p>
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <ImageUploadBox label="Mặt trước" preview={cccd.front?.preview} onChange={selectCccd('front')} onRemove={removeCccd('front')} />
                                    <ImageUploadBox label="Mặt sau" preview={cccd.back?.preview} onChange={selectCccd('back')} onRemove={removeCccd('back')} />
                                </div>
                                {cccd.front && cccd.back && (
                                    <button type="button" onClick={handleUploadCccd} disabled={isUploadingCCCD}
                                        className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] py-3 text-sm font-bold text-white hover:bg-[#004ac6] disabled:opacity-50">
                                        {isUploadingCCCD ? <Loader size={18} className="animate-spin" /> : <Upload size={18} />} Lưu ảnh CCCD
                                    </button>
                                )}
                            </Card>
                        )}

                        {isSignedByTenant && (
                            <Card id="signing-section">
                                <CardHeader mark={<PenLine size={18} />} title="XÁC NHẬN VÀ KÝ" />
                                <div className="mb-6">
                                    <CommitCheck checked={acceptedTerms} onChange={() => setAcceptedTerms(value => !value)}>
                                        Tôi xác nhận đã kiểm tra thông tin người thuê và đồng ý với các điều khoản hợp đồng.
                                    </CommitCheck>
                                </div>
                                <SignatureField title="Chữ ký chủ trọ" padRef={signaturePadRef} />
                            </Card>
                        )}
                    </div>

                    <aside className="lg:sticky lg:top-6 lg:col-span-4">
                        <div className="space-y-5 rounded-xl border border-[#c3c6d7] bg-white p-5 sm:p-6">
                            <div className="border-b border-[#c3c6d7]/50 pb-4">
                                <h2 className="text-2xl font-semibold text-[#191b23]">{contract.building_name}</h2>
                                <p className="mt-0.5 text-sm font-medium text-[#004ac6]">Phòng {contract.room_number}</p>
                            </div>

                            <div className="divide-y divide-[#c3c6d7]/40">
                                <InfoRow label="Giá thuê / tháng" value={vnd(contract.monthly_price)} />
                                <InfoRow label="Tiền cọc" value={vnd(contract.deposit_amount)} />
                                {months && <InfoRow label="Thời hạn" value={`${months} tháng`} accent />}
                                <InfoRow label="Số người ở" value={`${contract.occupants || 1} người`} />
                                {maxVehiclesText(contract.max_vehicles) && <InfoRow label="Phương tiện tối đa" value={maxVehiclesText(contract.max_vehicles)} />}
                                {electricVehicleText(contract.allow_electric_vehicle) && <InfoRow label="Xe điện" value={electricVehicleText(contract.allow_electric_vehicle)} />}
                                {contract.end_date && <InfoRow label="Ngày kết thúc" value={longDate(contract.end_date)} />}
                            </div>

                            <div className="rounded-lg bg-surface-low px-4 py-2">
                                <SignerRow name="Người thuê" signedAt={contract.tenant_signed_at} />
                                <SignerRow name="Chủ nhà (bạn)" signedAt={contract.landlord_signed_at} />
                            </div>

                            {isSignedByTenant && (
                                <div>
                                    <button type="button" onClick={handleSign} disabled={!canSign || isSigning}
                                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-4 py-3.5 text-sm font-bold uppercase text-white hover:bg-[#004ac6] disabled:cursor-not-allowed disabled:opacity-50">
                                        {isSigning ? <Loader size={20} className="animate-spin" /> : <><CircleCheck size={20} /> Ký xác nhận hợp đồng</>}
                                    </button>
                                    {!canSign && (
                                        <ul className="mt-2 list-disc pl-5 text-sm text-[#7d2d00]">
                                            {!hasHandoverInfo && <li>Nhập chỉ số điện, nước bàn giao</li>}
                                            {!acceptedTerms && <li>Đánh dấu ô xác nhận đồng ý</li>}
                                        </ul>
                                    )}
                                </div>
                            )}

                            <div className="flex items-start gap-3 rounded-lg border border-[#c3c6d7]/50 bg-surface-low p-4">
                                <ShieldCheck size={20} className="mt-0.5 shrink-0 text-[#004ac6]" />
                                <div>
                                    <p className="mb-1 text-xs font-semibold uppercase text-[#004ac6]">Bảo vệ pháp lý</p>
                                    <p className="text-sm italic text-[#434655]">Hợp đồng điện tử có đầy đủ giá trị pháp lý theo Luật Giao dịch điện tử Việt Nam.</p>
                                </div>
                            </div>
                        </div>
                    </aside>
                </div>
            </div>

            {popup === 'terms' && <TermsModal terms={terms} onClose={() => setPopup(null)} />}
            {popup === 'edit-terms' && <TermsEditorModal sections={sections} onSave={handleSaveTerms} onClose={() => setPopup(null)} />}
            {popup === 'handover' && (
                <HandoverModal
                    contractId={id}
                    onClose={() => setPopup(null)}
                    onSaved={() => {
                        setPopup(null);
                        toast.success('Đã lưu thông tin bàn giao');
                        fetchContract();
                    }}
                />
            )}
            {zoomImage && (
                <Modal title={`CCCD ${zoomImage.label.toLowerCase()}`} onClose={() => setZoomImage(null)}>
                    <img src={zoomImage.url} alt={`CCCD ${zoomImage.label.toLowerCase()}`} className="mx-auto max-h-[65vh] max-w-full object-contain" />
                </Modal>
            )}
        </div>
    );
};

export default LandlordContractDetail;
