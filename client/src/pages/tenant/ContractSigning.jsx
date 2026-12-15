import { maxVehiclesText, electricVehicleText } from '../../utils/vehicleRules';
import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
    ArrowLeft, CircleCheck, ShieldCheck, CheckCircle2,
    ChevronRight, Loader2, AlertCircle
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import axios from 'axios';
import contractService from '../../services/contractService';
import { getRoleBasePath } from '../../utils/rolePaths';
import { contractTerms } from '../../utils/contractText';
import ContractReview from '../../components/tenant/ContractReview';
import PersonalInfoStep from '../../components/tenant/PersonalInfoStep';
import ContractOptionsStep from '../../components/tenant/ContractOptionsStep';
import SigningStep from '../../components/tenant/SigningStep';
import { InfoRow } from '../../components/contract/signingUi';

/* ─── constants ─────────────────────────────────────── */
const DURATION_OPTIONS = [
    { months: 3,  label: '3 tháng' },
    { months: 6,  label: '6 tháng' },
    { months: 12, label: '12 tháng' },
    { months: 24, label: '24 tháng' },
];

/* ─── helpers ───────────────────────────────────────── */
const fmt = (n) => new Intl.NumberFormat('vi-VN').format(n ?? 0);
const fmtDate = (s) => {
    if (!s) return '--';
    return new Date(s).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
const addMonths = (dateStr, m) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    d.setMonth(d.getMonth() + m);
    return d.toISOString().split('T')[0];
};
/* ═══════════════════════════════════════════════════════
   MAIN COMPONENT
══════════════════════════════════════════════════════ */
const ContractSigning = () => {
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const bookingId = searchParams.get('bookingId');
    const navigate = useNavigate();
    const signaturePadRef = useRef(null);
    const { user } = useSelector(state => state.auth);
    const basePath = getRoleBasePath(user?.role);

    /* state */
    const [contract, setContract]   = useState(null);
    const [loading, setLoading]     = useState(true);
    const [signing, setSigning]     = useState(false);
    const [activeStep, setActiveStep] = useState(0);

    /* personal info */
    const [info, setInfo] = useState({ full_name: '', id_number: '', dob: '', address: '' });

    /* address select (tỉnh/quận/phường qua API) */
    const [addressDetail, setAddressDetail] = useState('');
    const [provinces, setProvinces] = useState([]);
    const [districts, setDistricts] = useState([]);
    const [wards, setWards] = useState([]);
    const [selProvince, setSelProvince] = useState('');
    const [selDistrict, setSelDistrict] = useState('');
    const [selWard, setSelWard] = useState('');

    /* CCCD images */
    const [frontFile, setFrontFile]       = useState(null);
    const [frontPreview, setFrontPreview] = useState(null);
    const [backFile, setBackFile]         = useState(null);
    const [backPreview, setBackPreview]   = useState(null);

    /* contract options */
    const [duration, setDuration]   = useState(12);
    const [startDate, setStartDate] = useState('');
    const [occupants, setOccupants] = useState(1);

    /* commitments */
    const [commits, setCommits] = useState({
        read: false, agree: false, correct: false, legal: false
    });
    const allCommitted = Object.values(commits).every(Boolean);

    /* computed */
    const endDate = startDate ? addMonths(startDate, duration) : '';
    // en-CA prints the local date as yyyy-mm-dd.
    const terms   = contractTerms(contract, { info, startDate, endDate, today: new Date().toLocaleDateString('en-CA') });

    /* ── fetch contract ── */
    useEffect(() => {
        (async () => {
            try {
                const data = await contractService.getContractDetail(id, bookingId);
                setContract(data);
                setStartDate(data.start_date ? data.start_date.split('T')[0] : '');
                if (data.occupants) setOccupants(Number(data.occupants));
                // pre-fill if tenant info already saved
                if (data.tenant_full_name) {
                    setInfo({
                        full_name: data.tenant_full_name,
                        id_number: data.tenant_id_number || '',
                        dob: data.tenant_dob ? data.tenant_dob.split('T')[0] : '',
                        address: data.tenant_address || ''
                    });
                    // Địa chỉ cũ được lưu dạng chuỗi tự do, không tách lại được
                    // thành tỉnh/quận/phường — giữ nguyên trong ô số nhà/đường để
                    // không mất dữ liệu, tenant chọn lại 3 cấp nếu muốn cập nhật.
                    setAddressDetail(data.tenant_address || '');
                }
                // detect contract duration from DB and snap to nearest option
                if (data.start_date && data.end_date) {
                    const months = Math.round(
                        (new Date(data.end_date) - new Date(data.start_date)) / (1000 * 60 * 60 * 24 * 30)
                    );
                    const closest = DURATION_OPTIONS.reduce((p, c) =>
                        Math.abs(c.months - months) < Math.abs(p.months - months) ? c : p
                    );
                    setDuration(closest.months);
                }
            } catch {
                toast.error('Không thể tải thông tin hợp đồng');
            } finally {
                setLoading(false);
            }
        })();
    }, [id, bookingId]);

    /* ── address cascading select (tỉnh → quận/huyện → phường/xã) ── */
    useEffect(() => {
        axios.get('https://provinces.open-api.vn/api/?depth=1')
            .then(r => setProvinces(r.data))
            .catch(() => {});
    }, []);

    useEffect(() => {
        if (!selProvince) { setDistricts([]); return; }
        axios.get(`https://provinces.open-api.vn/api/p/${selProvince}?depth=2`)
            .then(r => { setDistricts(r.data.districts); setSelDistrict(''); setWards([]); })
            .catch(() => setDistricts([]));
    }, [selProvince]);

    useEffect(() => {
        if (!selDistrict) { setWards([]); return; }
        axios.get(`https://provinces.open-api.vn/api/d/${selDistrict}?depth=2`)
            .then(r => { setWards(r.data.wards); setSelWard(''); })
            .catch(() => setWards([]));
    }, [selDistrict]);

    useEffect(() => {
        const provinceName = provinces.find(p => p.code == selProvince)?.name;
        const districtName = districts.find(d => d.code == selDistrict)?.name;
        const wardName = wards.find(w => w.code == selWard)?.name;
        const full = [addressDetail, wardName, districtName, provinceName].filter(Boolean).join(', ');
        setInfo(p => ({ ...p, address: full }));
    }, [addressDetail, selProvince, selDistrict, selWard, provinces, districts, wards]);

    /* ── file handlers ── */
    const handleFile = (side) => (e) => {
        const file = e.target.files[0];
        // Cleared so the same photo can be picked again after being removed.
        e.target.value = '';
        if (!file) return;
        const url = URL.createObjectURL(file);
        if (side === 'front') { setFrontFile(file); setFrontPreview(url); }
        else                  { setBackFile(file);  setBackPreview(url);  }
    };

    const removeFile = (side) => () => {
        if (side === 'front') { setFrontFile(null); setFrontPreview(null); }
        else                  { setBackFile(null);  setBackPreview(null);  }
    };

    // The photos are optional, but the server takes them as a pair.
    const cccdIncomplete = Boolean(frontFile) !== Boolean(backFile);
    const CCCD_MESSAGE = 'Vui lòng chọn đủ hai mặt CCCD, hoặc xóa ảnh đã chọn';

    /* ── step nav helpers ── */
    const goNext = (from) => {
        if (from === 1) {
            if (!info.full_name || !info.id_number || !info.dob || !info.address) {
                toast.error('Vui lòng điền đầy đủ thông tin cá nhân (*)');
                return;
            }
            if (cccdIncomplete) { toast.error(CCCD_MESSAGE); return; }
        }
        setActiveStep(from + 1);
    };

    /* ── sign submit ── */
    const handleSign = async () => {
        if (!startDate || !endDate || !bookingId) { toast.error('Vui lòng chọn ngày bắt đầu và thời hạn thuê'); return; }
        // The step bar can skip past step 2, so the pair is checked again here.
        if (cccdIncomplete) { toast.error(CCCD_MESSAGE); setActiveStep(1); return; }
        if (signaturePadRef.current?.isEmpty()) { toast.error('Vui lòng ký tên bằng chuột hoặc màn hình cảm ứng'); return; }
        try {
            setSigning(true);
            const signature = signaturePadRef.current.toDataURL('image/png');
            // claimDraft is idempotent for the tenant who already owns this
            // draft (see claimDraftForTenant), so it's always safe to call —
            // this is also what persists the start date/duration the tenant
            // picked in step 3, even when the contract was auto-created with
            // placeholder dates when the booking was marked completed.
            await contractService.claimDraft(id, { bookingId: Number(bookingId), start_date: startDate, end_date: endDate, occupants });
            await contractService.updatePersonalInfo(id, info);
            if (frontFile && backFile) {
                await contractService.uploadCCCD(id, frontFile, backFile);
            }
            await contractService.saveTenantSignature(id, signature);
            await contractService.tenantSign(id);
            toast.success('Ký hợp đồng thành công! Chờ chủ nhà xác nhận.');
            navigate(`${basePath}/my-contract/${id}`);
        } catch (err) {
            toast.error(err.response?.data?.message || err.message || 'Lỗi khi ký hợp đồng');
        } finally {
            setSigning(false);
        }
    };

    /* ── loading / not found ── */
    if (loading) return (
        <div className="min-h-screen flex items-center justify-center">
            <Loader2 size={40} className="text-indigo-500 animate-spin" />
        </div>
    );
    if (!contract) return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4">
            <AlertCircle size={40} className="text-red-400" />
            <p className="text-gray-500 font-bold">Không tìm thấy hợp đồng.</p>
        </div>
    );

    /* ─────────────────────────────────────────────── */
    const STEPS = ['Xem hợp đồng', 'Thông tin cá nhân', 'Tùy chọn', 'Ký kết'];

    return (
        <div className="min-h-full bg-surface">
            <div className="mx-auto max-w-[1280px] px-4 py-6 md:px-8 md:py-8">

                {/* ── Header ── */}
                <header className="mb-6 flex items-center gap-4">
                    <button type="button" onClick={() => navigate(-1)} aria-label="Quay lại"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#c3c6d7] bg-white text-[#191b23] hover:bg-surface-low">
                        <ArrowLeft size={20} />
                    </button>
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#004ac6]">Xác thực &amp; Ký kết trực tuyến</p>
                        <h1 className="text-2xl font-semibold text-[#191b23] sm:text-3xl">Hoàn tất hợp đồng thuê</h1>
                    </div>
                </header>

                {/* ── Step bar ── */}
                <nav aria-label="Tiến trình ký hợp đồng" className="mb-8">
                    <ol className="flex flex-wrap items-center gap-2 md:gap-3">
                        {STEPS.map((label, i) => {
                            const isDone   = activeStep > i;
                            const isActive = activeStep === i;
                            return (
                                <li key={label} className="flex items-center gap-2 md:gap-3">
                                    <button type="button" onClick={() => setActiveStep(i)} aria-current={isActive ? 'step' : undefined}
                                        className={`flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold uppercase ${
                                            isActive ? 'border-[#2563eb] bg-[#2563eb] text-white'
                                            : isDone ? 'border-[#dae2ff] bg-[#dae2ff] text-[#394668]'
                                                     : 'border-[#c3c6d7] bg-white text-[#434655] hover:bg-surface-low'
                                        }`}>
                                        {isDone ? <CheckCircle2 size={16} /> : <span>{i + 1}.</span>}
                                        {label}
                                    </button>
                                    {i < STEPS.length - 1 && <ChevronRight size={18} className="hidden text-[#737686] sm:block" />}
                                </li>
                            );
                        })}
                    </ol>
                </nav>

                {/* ── Main grid ── */}
                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-6">

                    {/* ══ LEFT — steps ══════════════════════════════════ */}
                    <div className="min-w-0 space-y-6 lg:col-span-8">

                        {/* ─ STEP 0: View Contract ─ */}
                        {activeStep === 0 && (
                            <ContractReview contract={contract} terms={terms} onNext={() => setActiveStep(1)} />
                        )}

                        {/* ─ STEP 1: Personal Info + CCCD ─ */}
                        {activeStep === 1 && (
                            <PersonalInfoStep
                                info={info}
                                setInfo={setInfo}
                                addressDetail={addressDetail}
                                setAddressDetail={setAddressDetail}
                                addressSelects={[
                                    { label: 'Tỉnh/Thành', value: selProvince, onChange: setSelProvince, options: provinces },
                                    { label: 'Quận/Huyện', value: selDistrict, onChange: setSelDistrict, options: districts, disabled: !selProvince },
                                    { label: 'Phường/Xã', value: selWard, onChange: setSelWard, options: wards, disabled: !selDistrict },
                                ]}
                                previews={{ front: frontPreview, back: backPreview }}
                                onFile={handleFile}
                                onRemoveFile={removeFile}
                                onBack={() => setActiveStep(0)}
                                onNext={() => goNext(1)}
                            />
                        )}

                        {/* ─ STEP 2: Contract Options ─ */}
                        {activeStep === 2 && (
                            <ContractOptionsStep
                                startDate={startDate}
                                setStartDate={setStartDate}
                                durations={DURATION_OPTIONS}
                                duration={duration}
                                setDuration={setDuration}
                                startLabel={fmtDate(startDate)}
                                endLabel={fmtDate(endDate)}
                                occupants={occupants}
                                setOccupants={setOccupants}
                                servicePrice={contract.service_price}
                                maxOccupants={contract.max_occupants}
                                onBack={() => setActiveStep(1)}
                                onNext={() => {
                                    if (!startDate) { toast.error('Vui lòng chọn ngày bắt đầu thuê'); return; }
                                    setActiveStep(3);
                                }}
                            />
                        )}

                        {/* ─ STEP 3: Commitment + Signature ─ */}
                        {activeStep === 3 && (
                            <SigningStep
                                duration={duration}
                                occupants={occupants}
                                commits={commits}
                                onToggle={key => setCommits(c => ({ ...c, [key]: !c[key] }))}
                                padRef={signaturePadRef}
                                onBack={() => setActiveStep(2)}
                            />
                        )}
                    </div>

                    {/* ══ RIGHT — sticky summary ══════════════════════════ */}
                    <aside className="lg:sticky lg:top-24 lg:col-span-4">
                        <div className="space-y-6 rounded-xl border border-[#c3c6d7] bg-white p-5 sm:p-6">
                            {/* Building */}
                            <div className="border-b border-[#c3c6d7]/50 pb-4">
                                <h2 className="text-2xl font-semibold text-[#191b23]">{contract.building_name}</h2>
                                <p className="mt-0.5 text-sm font-medium text-[#004ac6]">Phòng {contract.room_number}</p>
                            </div>

                            {/* Financial summary */}
                            <div className="divide-y divide-[#c3c6d7]/40">
                                <InfoRow label="Giá thuê / tháng" value={`${fmt(contract.monthly_price)}đ`} />
                                <InfoRow label="Tiền cọc"         value={`${fmt(contract.deposit_amount)}đ`} />
                                <InfoRow label="Thời hạn"         value={`${duration} tháng`} accent />
                                <InfoRow label="Ngày kết thúc"    value={fmtDate(endDate)} />
                                <InfoRow label="Số người ở"       value={`${occupants} người`} />
                                {maxVehiclesText(contract.max_vehicles) && <InfoRow label="Phương tiện tối đa" value={maxVehiclesText(contract.max_vehicles)} />}
                                {electricVehicleText(contract.allow_electric_vehicle) && <InfoRow label="Xe điện" value={electricVehicleText(contract.allow_electric_vehicle)} />}
                                {Number(contract.service_price) > 0 && (
                                    <InfoRow label="Phí dịch vụ / tháng" value={`${fmt(contract.service_price * occupants)}đ (${fmt(contract.service_price)}đ × ${occupants} người)`} />
                                )}
                            </div>

                            {/* Tenant summary */}
                            {info.full_name && (
                                <div className="space-y-1 rounded-lg bg-surface-low p-4">
                                    <p className="text-xs font-semibold uppercase text-[#004ac6]">Bên thuê xác nhận</p>
                                    <p className="font-bold text-[#191b23]">{info.full_name}</p>
                                    {info.id_number && <p className="text-sm text-[#434655]">CCCD: {info.id_number}</p>}
                                </div>
                            )}

                            {/* Sign button — only on step 3 */}
                            {activeStep === 3 && (
                                <button
                                    type="button"
                                    onClick={handleSign}
                                    disabled={signing || !allCommitted}
                                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-6 py-3.5 text-sm font-bold uppercase text-white hover:bg-[#004ac6] disabled:cursor-not-allowed disabled:opacity-50">
                                    {signing
                                        ? <Loader2 size={20} className="animate-spin" />
                                        : <><CircleCheck size={20} /> Hoàn tất ký hợp đồng</>
                                    }
                                </button>
                            )}

                            {/* Legal notice */}
                            <div className="flex items-start gap-3 rounded-lg border border-[#c3c6d7]/50 bg-surface-low p-4">
                                <ShieldCheck size={20} className="mt-0.5 shrink-0 text-[#004ac6]" />
                                <div>
                                    <p className="mb-1 text-xs font-semibold uppercase text-[#004ac6]">Bảo vệ pháp lý</p>
                                    <p className="text-sm italic text-[#434655]">
                                        Hợp đồng điện tử có đầy đủ giá trị pháp lý theo Luật Giao dịch điện tử Việt Nam.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </aside>

                </div>
            </div>
        </div>
    );
};

export default ContractSigning;
