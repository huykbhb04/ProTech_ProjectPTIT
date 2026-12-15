import { useEffect, useState } from 'react';
import VehicleRuleFields from './VehicleRuleFields';
import propertyService from '../../services/propertyService';
import { useSelector } from 'react-redux';
import { X, Sparkles, Eye, Send, Loader, Globe, MapPin } from 'lucide-react';
import listingService from '../../services/listingService';
import monetizationService from '../../services/monetizationService';
import aiService from '../../services/aiService';

const AMENITIES_NAME_MAP = {
    fridge: 'Tủ lạnh',
    air_conditioner: 'Điều hòa',
    washing_machine: 'Máy giặt',
    television: 'Tivi',
    bed: 'Giường',
    wardrobe: 'Tủ quần áo',
    table: 'Bàn',
};

const formatVnd = (value) => new Intl.NumberFormat('vi-VN').format(Number(value || 0));

const getRoomAmenityNames = (room) => {
    try {
        const roomAmenities = typeof room.amenities === 'string' ? JSON.parse(room.amenities) : (room.amenities || {});
        return Object.keys(AMENITIES_NAME_MAP).filter((id) => roomAmenities[id]).map((id) => AMENITIES_NAME_MAP[id]);
    } catch {
        return [];
    }
};

/**
 * Popup "Đăng tin cho thuê" (tạo tin đăng) + "Xem trước tin đăng", dùng chung cho
 * BuildingDetail.jsx (đăng tin từ phòng trống trong tòa nhà) và Listings.jsx
 * (nút "Thêm tin đăng mới" sau khi chọn phòng trống) để cùng một giao diện,
 * không điều hướng sang trang/mục khác.
 */
const CreateListingModal = ({ room, building, onClose, onCreated }) => {
    const { token } = useSelector((state) => state.auth);
    const [vehicleRules, setVehicleRules] = useState({ max_vehicles: room.max_vehicles ?? '', allow_electric_vehicle: room.allow_electric_vehicle ?? '' });
    const [step, setStep] = useState('form'); // 'form' | 'preview'
    const [title, setTitle] = useState(`Phòng ${room.room_number} tại ${building?.name || room.building_name || ''}`);
    const [description, setDescription] = useState(room.description || '');
    const [rentPrice, setRentPrice] = useState(room.base_price || 0);
    const [generatingDesc, setGeneratingDesc] = useState(false);
    const [plans, setPlans] = useState([]);
    const [plansLoading, setPlansLoading] = useState(true);
    const [wallet, setWallet] = useState(0);
    const [planId, setPlanId] = useState('draft');
    const [days, setDays] = useState(30);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [packages, standardPrice, walletInfo] = await Promise.all([
                    monetizationService.getPackages(token),
                    monetizationService.getStandardRenewalPrice(token),
                    monetizationService.getWalletInfo(token),
                ]);
                if (!active) return;
                const normalizedPackages = Array.isArray(packages) ? packages.filter(p => p.is_active).map(p => ({
                    id: p.package_id ? `package_${p.package_id}` : p.id,
                    label: p.name || p.label || 'Gói tin',
                    price: p.price,
                    duration_days: p.duration_days,
                })) : [];
                setPlans([{ id: 'standard', label: 'Gia hạn thường', price_per_day: Number(standardPrice?.pricePerDay || 10000) }, ...normalizedPackages]);
                setWallet(Number(walletInfo?.balance || 0));
            } catch (err) {
                console.error(err);
            } finally {
                if (active) setPlansLoading(false);
            }
        })();
        return () => { active = false; };
    }, [token]);

    const standardPlan = plans.find(p => p.id === 'standard') || { price_per_day: 10000 };
    const selectedPackage = plans.find(p => p.id === planId && p.id !== 'standard');
    const isDraft = planId === 'draft';
    const isPackagePlan = !!selectedPackage;
    const effectiveDays = isDraft ? 0 : (isPackagePlan ? Number(selectedPackage.duration_days || 30) : days);
    const total = isDraft ? 0 : (isPackagePlan ? Number(selectedPackage.price || 0) : Number(standardPlan.price_per_day || 0) * days);
    const insufficientBalance = !isDraft && wallet < total;
    const amenityNames = getRoomAmenityNames(room);

    const handleGenerateDescription = async () => {
        setGeneratingDesc(true);
        try {
            const res = await aiService.generateDescription({
                title,
                price: rentPrice,
                area: room.area,
                location: building?.name || room.building_name || 'Tòa nhà',
                amenities: amenityNames,
            });
            if (res.description) setDescription(res.description);
        } catch (err) {
            alert('Lỗi AI: ' + (err.message || 'không thể tạo mô tả'));
        } finally {
            setGeneratingDesc(false);
        }
    };

    const canSubmit = title.trim() && description.trim() && Number(rentPrice) > 0 && !insufficientBalance;

    const handlePublish = async () => {
        if (!title.trim()) { alert('Vui lòng nhập tiêu đề tin đăng'); return; }
        if (!description.trim()) { alert('Vui lòng nhập mô tả chi tiết'); return; }
        if (Number(rentPrice) <= 0) { alert('Giá hiển thị phải lớn hơn 0đ'); return; }
        if (insufficientBalance) { alert('Số dư ví không đủ để thanh toán gói đã chọn. Hãy chọn "Lưu nháp" hoặc nạp thêm tiền vào ví.'); return; }

        setSubmitting(true);
        try {
            // Quy định để xe nằm ở phòng; lưu vào phòng để tin đăng và hợp đồng cùng đọc một nguồn.
            if (String(vehicleRules.max_vehicles ?? '') !== String(room.max_vehicles ?? '') || String(vehicleRules.allow_electric_vehicle ?? '') !== String(room.allow_electric_vehicle ?? '')) {
                await propertyService.updateRoom(room.room_id, vehicleRules);
            }
            const payload = {
                room_id: room.room_id,
                title: title.trim(),
                description: description.trim(),
                rent_price: Number(rentPrice),
                deposit_amount: Number(rentPrice),
                electricity_price: Number(room.electricity_price || 0),
                water_price: Number(room.water_price || 0),
                service_price: Number(room.service_price || 0),
                amenities: (() => {
                    try { return typeof room.amenities === 'string' ? JSON.parse(room.amenities) : (room.amenities || {}); }
                    catch { return {}; }
                })(),
            };
            const res = await listingService.createListing(payload);
            const listingId = res?.listingId;

            if (!isDraft && listingId) {
                try {
                    await monetizationService.processPayment({
                        listingId,
                        paymentType: isPackagePlan ? 'package' : 'listing_renewal',
                        referenceId: isPackagePlan ? selectedPackage.id : listingId,
                        paymentMethod: 'wallet',
                        durationDays: effectiveDays,
                        amount: total,
                    }, token);
                    alert(`Đăng tin thành công! Tin đăng sẽ hiển thị trong ${effectiveDays} ngày.`);
                } catch (payErr) {
                    alert('Đã tạo tin đăng nhưng thanh toán thất bại: ' + (payErr.response?.data?.message || payErr.message) + '. Tin đang ở trạng thái tạm ẩn, vào trang Tin đăng để gia hạn khi sẵn sàng.');
                }
            } else {
                alert('Đã lưu tin đăng ở trạng thái tạm ẩn. Vào trang Tin đăng để kích hoạt hiển thị khi sẵn sàng.');
            }
            onCreated();
        } catch (err) {
            alert(err.response?.data?.message || 'Không thể tạo tin đăng');
        } finally {
            setSubmitting(false);
        }
    };

    const durationOptions = [7, 15, 30, 60];

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(12,26,58,0.55)', fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            <div className="w-full max-w-3xl rounded-2xl flex flex-col max-h-[90vh] overflow-hidden shadow-2xl" style={{ backgroundColor: '#ffffff' }}>
                {/* Header */}
                <div className="px-6 py-5 border-b flex items-start justify-between gap-4 shrink-0" style={{ borderColor: '#c3c6d7' }}>
                    <div className="space-y-1">
                        <div className="flex items-center gap-3 flex-wrap">
                            <h2 className="text-[24px] font-semibold text-[#191b23]">
                                {step === 'form' ? `Đăng tin cho thuê - ${room.room_number}` : `Xem trước tin đăng - ${room.room_number}`}
                            </h2>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium" style={{ backgroundColor: 'rgba(219,225,255,0.6)', color: '#004ac6' }}>
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: '#2563eb' }} />
                                Phòng trống
                            </span>
                        </div>
                        <p className="text-sm text-[#737686] flex items-center gap-1.5">
                            <Sparkles size={15} style={{ color: '#004ac6' }} />
                            {step === 'form'
                                ? `Tự động lấy thông tin từ phòng ${room.room_number} • ${building?.name || room.building_name || ''}`
                                : 'Đây là bản xem trước hiển thị với khách thuê'}
                        </p>
                    </div>
                    <button onClick={onClose} aria-label="Đóng" className="w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-[#f3f3fe]" style={{ color: '#737686' }}>
                        <X size={20} />
                    </button>
                </div>

                {step === 'form' ? (
                    <>
                        {/* Body: Form */}
                        <div className="p-6 space-y-6 overflow-y-auto flex-1">
                            <div className="space-y-2">
                                <label className="block text-sm font-medium text-[#191b23]">Tiêu đề tin đăng <span style={{ color: '#ba1a1a' }}>*</span></label>
                                <input
                                    type="text"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    className="w-full px-4 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                    style={{ borderColor: '#c3c6d7' }}
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div className="space-y-2">
                                    <label className="block text-sm font-medium text-[#191b23]">Giá hiển thị (đ/tháng)</label>
                                    <input
                                        type="number"
                                        value={rentPrice}
                                        onChange={(e) => setRentPrice(parseFloat(e.target.value) || 0)}
                                        className="w-full px-4 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                        style={{ borderColor: '#c3c6d7' }}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="block text-sm font-medium text-[#191b23]">Diện tích</label>
                                    <input
                                        type="text"
                                        readOnly
                                        value={`${room.area} m²`}
                                        className="w-full px-4 py-2.5 rounded-lg border text-sm cursor-not-allowed"
                                        style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#737686' }}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="block text-sm font-medium text-[#191b23]">Vị trí tầng</label>
                                    <input
                                        type="text"
                                        readOnly
                                        value={`Tầng ${room.floor}`}
                                        className="w-full px-4 py-2.5 rounded-lg border text-sm cursor-not-allowed"
                                        style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#737686' }}
                                    />
                                </div>
                            </div>

                            <VehicleRuleFields value={vehicleRules} onChange={setVehicleRules} />

                            <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <label className="block text-sm font-medium text-[#191b23]">Mô tả chi tiết tin đăng</label>
                                    <button
                                        type="button"
                                        onClick={handleGenerateDescription}
                                        disabled={generatingDesc}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors disabled:opacity-50"
                                        style={{ backgroundColor: 'rgba(219,225,255,0.6)', color: '#004ac6' }}
                                    >
                                        <Sparkles size={13} /> {generatingDesc ? 'Đang tạo...' : 'AI Gợi ý mô tả'}
                                    </button>
                                </div>
                                <textarea
                                    rows={3}
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    className="w-full px-4 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all resize-none"
                                    style={{ borderColor: '#c3c6d7' }}
                                />
                            </div>

                            <div className="space-y-3">
                                <label className="block text-sm font-medium text-[#191b23]">
                                    Thời hạn hiển thị tin {plansLoading && <span className="text-xs font-normal" style={{ color: '#737686' }}>(Đang tải giá...)</span>}
                                </label>
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setPlanId('draft')}
                                        className="relative flex flex-col p-3.5 rounded-xl border-2 text-left transition-all"
                                        style={isDraft ? { borderColor: '#2563eb', backgroundColor: 'rgba(219,225,255,0.5)' } : { borderColor: '#c3c6d7' }}
                                    >
                                        <span className="text-sm font-semibold text-[#191b23]">Lưu nháp</span>
                                        <span className="text-xs mt-1" style={{ color: '#737686' }}>Chưa hiển thị</span>
                                    </button>
                                    {durationOptions.map(d => (
                                        <button
                                            key={d}
                                            type="button"
                                            onClick={() => { setPlanId('standard'); setDays(d); }}
                                            className="relative flex flex-col p-3.5 rounded-xl border-2 text-left transition-all"
                                            style={(planId === 'standard' && days === d) ? { borderColor: '#2563eb', backgroundColor: 'rgba(219,225,255,0.5)' } : { borderColor: '#c3c6d7' }}
                                        >
                                            <span className="text-sm font-semibold text-[#191b23]">{d} ngày</span>
                                            <span className="text-xs mt-1" style={{ color: '#515d81' }}>{formatVnd(standardPlan.price_per_day * d)} đ</span>
                                        </button>
                                    ))}
                                    {plans.filter(p => p.id !== 'standard').map(p => (
                                        <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => setPlanId(p.id)}
                                            className="relative flex flex-col p-3.5 rounded-xl border-2 text-left transition-all"
                                            style={planId === p.id ? { borderColor: '#2563eb', backgroundColor: 'rgba(219,225,255,0.5)' } : { borderColor: '#c3c6d7' }}
                                        >
                                            <span className="text-sm font-semibold text-[#191b23]">{p.label}</span>
                                            <span className="text-xs mt-1" style={{ color: '#515d81' }}>{p.duration_days} ngày • {formatVnd(p.price)} đ</span>
                                        </button>
                                    ))}
                                </div>
                                <div className="flex items-center justify-between px-4 py-2.5 rounded-lg text-sm" style={{ backgroundColor: '#f3f3fe' }}>
                                    <span style={{ color: '#434655' }}>Tổng thanh toán: <strong style={{ color: '#191b23' }}>{formatVnd(total)} đ</strong></span>
                                    <span style={{ color: insufficientBalance ? '#ba1a1a' : '#434655' }}>Số dư ví: <strong>{formatVnd(wallet)} đ</strong></span>
                                </div>
                                {insufficientBalance && (
                                    <p className="text-xs" style={{ color: '#ba1a1a' }}>Số dư ví không đủ. Chọn "Lưu nháp" hoặc nạp thêm tiền ở trang Thu chi.</p>
                                )}
                            </div>

                            <div className="px-4 py-3 rounded-xl text-sm flex items-center gap-2.5" style={{ backgroundColor: 'rgba(219,225,255,0.4)', color: '#394668' }}>
                                <Globe size={18} style={{ color: '#004ac6' }} />
                                Tin đăng sẽ hiển thị công khai trên PropTech cho khách thuê tìm phòng.
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 border-t flex items-center justify-between gap-3 shrink-0" style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe' }}>
                            <button onClick={onClose} className="px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors hover:bg-white" style={{ color: '#434655' }}>
                                Hủy
                            </button>
                            <div className="flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setStep('preview')}
                                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors hover:bg-[#f3f3fe]"
                                    style={{ borderColor: '#c3c6d7', color: '#191b23', backgroundColor: '#ffffff' }}
                                >
                                    <Eye size={18} /> Xem trước tin
                                </button>
                                <button
                                    type="button"
                                    onClick={handlePublish}
                                    disabled={!canSubmit || submitting}
                                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-all"
                                    style={{ backgroundColor: '#2563eb' }}
                                >
                                    {submitting ? <Loader size={16} className="animate-spin" /> : <Send size={16} />} Đăng tin ngay
                                </button>
                            </div>
                        </div>
                    </>
                ) : (
                    <>
                        {/* Body: Preview */}
                        <div className="p-6 space-y-5 overflow-y-auto flex-1">
                            {room.images?.length > 0 || (typeof room.images === 'string' && room.images !== '[]') ? (
                                (() => {
                                    const imgs = Array.isArray(room.images) ? room.images : (() => { try { return JSON.parse(room.images); } catch { return []; } })();
                                    if (!imgs.length) return null;
                                    return (
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                            <div className="md:col-span-2 relative rounded-xl overflow-hidden aspect-[16/10]" style={{ backgroundColor: '#f3f3fe' }}>
                                                <img src={imgs[0]} alt="" className="w-full h-full object-cover" />
                                                <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
                                                    <span className="px-3 py-1 rounded-full text-xs font-medium shadow-sm" style={{ backgroundColor: 'rgba(255,255,255,0.95)', color: '#004ac6' }}>Phòng trống</span>
                                                    <span className="px-3 py-1 rounded-full text-xs font-medium" style={{ backgroundColor: 'rgba(12,26,58,0.85)', color: '#ffffff' }}>
                                                        {isDraft ? 'Lưu nháp' : `${isPackagePlan ? selectedPackage.label : 'Tin thường'} • ${effectiveDays} ngày`}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-2 md:grid-cols-1 gap-3">
                                                {imgs.slice(1, 3).map((img, i) => (
                                                    <div key={i} className="relative rounded-xl overflow-hidden aspect-[16/10] md:aspect-auto md:h-full" style={{ backgroundColor: '#f3f3fe' }}>
                                                        <img src={img} alt="" className="w-full h-full object-cover" />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })()
                            ) : null}

                            <div className="space-y-2">
                                <h3 className="text-[20px] font-bold text-[#191b23] leading-snug">{title}</h3>
                                <div className="flex items-start gap-2 text-sm text-[#434655]">
                                    <MapPin size={18} style={{ color: '#004ac6' }} className="shrink-0 mt-0.5" />
                                    <span>{building?.address || room.address || 'Chưa có địa chỉ'}</span>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-4 p-4 rounded-xl border" style={{ backgroundColor: '#f3f3fe', borderColor: '#c3c6d7' }}>
                                <div>
                                    <div className="text-xs text-[#737686]">Giá thuê</div>
                                    <div className="text-lg font-bold" style={{ color: '#004ac6' }}>{formatVnd(rentPrice)} đ/tháng</div>
                                </div>
                                <div className="border-l pl-4" style={{ borderColor: '#c3c6d7' }}>
                                    <div className="text-xs text-[#737686]">Diện tích</div>
                                    <div className="text-lg font-semibold text-[#191b23]">{room.area} m²</div>
                                </div>
                                <div className="border-l pl-4" style={{ borderColor: '#c3c6d7' }}>
                                    <div className="text-xs text-[#737686]">Vị trí</div>
                                    <div className="text-lg font-semibold text-[#191b23]">Tầng {room.floor}</div>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <div className="text-sm font-semibold text-[#191b23]">Mô tả chi tiết</div>
                                <p className="text-sm text-[#434655] leading-relaxed whitespace-pre-wrap">{description || 'Chưa có mô tả.'}</p>
                            </div>

                            {amenityNames.length > 0 && (
                                <div className="space-y-2">
                                    <div className="text-sm font-semibold text-[#191b23]">Tiện nghi đi kèm</div>
                                    <div className="flex flex-wrap gap-2">
                                        {amenityNames.map((name) => (
                                            <span key={name} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm text-[#191b23]" style={{ backgroundColor: '#f3f3fe', borderColor: '#c3c6d7' }}>
                                                {name}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="px-4 py-3 rounded-xl flex items-center gap-2.5 text-sm" style={{ backgroundColor: 'rgba(219,225,255,0.5)', color: '#394668' }}>
                                <Globe size={18} style={{ color: '#004ac6' }} />
                                {isDraft
                                    ? <>Tin sẽ được lưu ở trạng thái <strong>tạm ẩn</strong> — chưa thanh toán nên chưa hiển thị cho khách thuê.</>
                                    : <>Gói hiển thị: <strong>{isPackagePlan ? selectedPackage.label : 'Tin thường'}</strong> • Thời hạn: <strong>{effectiveDays} ngày ({formatVnd(total)} đ)</strong></>}
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 border-t flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0" style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe' }}>
                            <p className="text-sm text-[#737686]">Đây là bản xem trước hiển thị với khách thuê</p>
                            <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                                <button
                                    type="button"
                                    onClick={() => setStep('form')}
                                    className="px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors hover:bg-white"
                                    style={{ borderColor: '#c3c6d7', color: '#191b23', backgroundColor: '#ffffff' }}
                                >
                                    Quay lại chỉnh sửa
                                </button>
                                <button
                                    type="button"
                                    onClick={handlePublish}
                                    disabled={!canSubmit || submitting}
                                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-all"
                                    style={{ backgroundColor: '#2563eb' }}
                                >
                                    {submitting ? <Loader size={16} className="animate-spin" /> : <Send size={16} />} Đăng tin ngay
                                </button>
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default CreateListingModal;
