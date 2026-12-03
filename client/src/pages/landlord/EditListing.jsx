import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { toast } from 'react-hot-toast';
import { ArrowLeft, Loader, Sparkles, CalendarClock, ShieldCheck, BadgePlus, RotateCw, CheckCircle2, Home, MapPin } from 'lucide-react';
import listingService from '../../services/listingService';
import propertyService from '../../services/propertyService';
import aiService from '../../services/aiService';
import { getBuilding, getRooms } from '../../features/properties/propertySlice';
import AiPriceSuggestionWidget from '../../components/ai/AiPriceSuggestionWidget';
import { extractFromDescription, OFFICIAL_PROPERTY_TYPES } from '../../utils/descriptionExtractor';

const RENEWAL_OPTIONS = [
  { id: 7, label: '7 ngày' },
  { id: 15, label: '15 ngày' },
  { id: 30, label: '30 ngày' },
  { id: 60, label: '60 ngày' },
];

const formatCurrency = (value) => new Intl.NumberFormat('vi-VN').format(Number(value || 0));

const EditListing = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { buildingId, roomId } = useParams();
  const { currentBuilding, rooms } = useSelector((state) => state.properties);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [room, setRoom] = useState(null);
  const [listing, setListing] = useState(null);
  const [renewDays, setRenewDays] = useState(30);
  const [form, setForm] = useState({
    title: '',
    description: '',
    rent_price: 0,
    deposit_amount: 0,
    electricity_price: 3500,
    water_price: 30000,
    service_price: 0,
    property_type: 'Phòng trọ',
    furniture_level: 'Nội thất cơ bản',
    max_occupants: 2,
    deposit_months: 1.0,
    has_ac: 0,
    has_water_heater: 0,
    has_parking: 0,
    has_wifi: 0,
    has_balcony: 0,
    has_private_bathroom: 0,
  });
  const [extractedListingData, setExtractedListingData] = useState({});

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const [roomDetails, listingData] = await Promise.all([
          propertyService.getRoomDetails(roomId),
          listingService.getListingByRoom(roomId).catch(() => null)
        ]);
        setRoom(roomDetails);
        setListing(listingData);

        const basePrice = Number(roomDetails?.base_price || 0);
        const bName = roomDetails?.building_name || 'Tòa nhà';
        const rNum = roomDetails?.room_number || roomId;
        const addr = roomDetails?.address_full || roomDetails?.address || '';
        const area = roomDetails?.area || 0;
        const floor = roomDetails?.floor || 1;

        let autoDesc = listingData?.description || roomDetails?.description || '';
        if (!autoDesc && roomDetails) {
          autoDesc = `Cho thuê phòng ${rNum} tại ${bName}, địa chỉ: ${addr}. Diện tích: ${area}m², tầng ${floor}. Không gian sạch sẽ, thoáng mát, an ninh đảm bảo. Đầy đủ tiện nghi sinh hoạt, thích hợp ở lâu dài.`;
        }

        const rawBuildingType = roomDetails?.building_type || roomDetails?.type;
        let mappedType = listingData?.property_type || 'Phòng trọ';
        if (!listingData?.property_type) {
          if (rawBuildingType === 'house' || rawBuildingType === 'Nhà nguyên căn') mappedType = 'Nhà nguyên căn';
          else if (rawBuildingType === 'apartment' || rawBuildingType === 'Căn hộ chung cư') mappedType = 'Căn hộ chung cư';
          else if (rawBuildingType === 'mini_apartment' || rawBuildingType === 'Căn hộ mini') mappedType = 'Căn hộ mini';
          else mappedType = 'Phòng trọ';
        }

        const roomAmenitiesObj = typeof roomDetails?.amenities === 'string'
          ? JSON.parse(roomDetails.amenities || '{}')
          : (roomDetails?.amenities || {});

        const calcAc = (roomDetails?.has_ac !== undefined && roomDetails?.has_ac !== null)
          ? Number(roomDetails.has_ac)
          : (roomAmenitiesObj.air_conditioner ? 1 : 0);
        const calcWh = (roomDetails?.has_water_heater !== undefined && roomDetails?.has_water_heater !== null)
          ? Number(roomDetails.has_water_heater)
          : (roomAmenitiesObj.water_heater ? 1 : 0);
        const calcPk = (roomDetails?.has_parking !== undefined && roomDetails?.has_parking !== null)
          ? Number(roomDetails.has_parking)
          : (roomAmenitiesObj.parking ? 1 : 0);
        const calcWf = (roomDetails?.has_wifi !== undefined && roomDetails?.has_wifi !== null)
          ? Number(roomDetails.has_wifi)
          : (roomAmenitiesObj.wifi ? 1 : 0);
        const calcBc = Number(roomDetails?.has_balcony || 0);
        const calcPb = Number(roomDetails?.has_private_bathroom || 0);
        const calcEl = (roomDetails?.has_elevator !== undefined && roomDetails?.has_elevator !== null)
          ? Number(roomDetails.has_elevator)
          : ((currentBuilding?.has_elevator || roomDetails?.building_has_elevator || roomAmenitiesObj.elevator || roomAmenitiesObj.thang_may) ? 1 : 0);

        setForm({
          title: listingData?.title || `Phòng ${rNum} - ${bName}${area ? ` (${area}m²)` : ''}`,
          description: autoDesc,
          rent_price: Number(listingData?.rent_price || basePrice || 0),
          deposit_amount: Number(listingData?.deposit_amount || basePrice || 0),
          electricity_price: Number(listingData?.electricity_price || roomDetails?.electricity_price || 3500),
          water_price: Number(listingData?.water_price || roomDetails?.water_price || 30000),
          service_price: Number(listingData?.service_price || roomDetails?.service_price || 0),
          property_type: mappedType,
          furniture_level: listingData?.furniture_level || (roomDetails?.furniture_level || 'Nội thất cơ bản'),
          max_occupants: Number(listingData?.max_occupants || roomDetails?.max_occupants || 2),
          deposit_months: Number(listingData?.deposit_months || 1.0),
          has_ac: calcAc,
          has_water_heater: calcWh,
          has_parking: calcPk,
          has_wifi: calcWf,
          has_balcony: calcBc,
          has_private_bathroom: calcPb,
          has_elevator: calcEl,
        });

        const activeBuildingId = buildingId || roomDetails?.building_id;
        if (activeBuildingId) {
          dispatch(getBuilding(activeBuildingId));
          dispatch(getRooms(activeBuildingId));
        }
      } catch (err) {
        console.error(err);
        toast.error('Không tải được dữ liệu phòng/tin đăng');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [roomId, buildingId, dispatch]);

  const activeBuildingId = buildingId || room?.building_id;
  const relatedRooms = useMemo(() => (Array.isArray(rooms) ? rooms : []).filter(r => String(r.building_id) === String(activeBuildingId)), [rooms, activeBuildingId]);

  const canSubmit = useMemo(() => 
    form.title.trim() && 
    form.description.trim() && 
    Number(form.rent_price) > 0 &&
    Number(form.electricity_price) > 0 &&
    Number(form.water_price) > 0, 
    [form]
  );
  const isPremium = !!listing?.premium_until && new Date(listing.premium_until) > new Date();

  const handleAIGenerate = async () => {
    setIsGeneratingAI(true);
    try {
      const amenitiesObj = typeof room?.amenities === 'string' ? JSON.parse(room.amenities || '{}') : (room?.amenities || {});
      const amenitiesList = Object.entries(amenitiesObj).filter(([_, v]) => v).map(([k]) => k);
      const res = await aiService.generateDescription({
        title: form.title,
        price: form.rent_price,
        area: room?.area || 25,
        location: room?.address_full || room?.address || currentBuilding?.address_full || currentBuilding?.address || 'Hà Nội',
        amenities: amenitiesList,
        type: room?.building_type || room?.type || currentBuilding?.type || 'phòng trọ'
      });
      if (res?.description) {
        setForm(prev => ({ ...prev, description: res.description }));
        toast.success('AI đã viết xong mô tả hấp dẫn!');
      }
    } catch (err) {
      console.error(err);
      toast.error('Lỗi khi AI viết mô tả: ' + (err.response?.data?.message || err.message));
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      if (listing?.listing_id) {
        await listingService.updateListing(listing.listing_id, {
          ...form,
          status: listing.status || 'active'
        });
        toast.success('Cập nhật tin đăng thành công');
      } else {
        const payload = {
          room_id: Number(roomId),
          title: form.title,
          description: form.description,
          rent_price: Number(form.rent_price),
          deposit_amount: Number(form.deposit_amount),
          category_id: null,
          electricity_price: Number(form.electricity_price),
          water_price: Number(form.water_price),
          service_price: Number(form.service_price),
          property_type: form.property_type,
          furniture_level: form.furniture_level,
          max_occupants: Number(form.max_occupants || 2),
          deposit_months: Number(form.deposit_months || 1.0),
          amenities: room?.amenities || {}
        };
        const res = await listingService.createListing(payload);
        toast.success('Tạo tin đăng thành công');
      }

      // Đồng bộ thông tin đặc trưng phòng vào CSDL rooms
      await propertyService.updateRoom(roomId, {
        has_ac: form.has_ac,
        has_water_heater: form.has_water_heater,
        has_parking: form.has_parking,
        has_wifi: form.has_wifi,
        has_balcony: form.has_balcony,
        has_private_bathroom: form.has_private_bathroom,
        has_elevator: form.has_elevator,
        furniture_level: form.furniture_level,
        max_occupants: form.max_occupants
      }).catch(err => console.warn('Could not sync room amenities:', err));

      navigate('/landlord/listings');
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Không thể lưu tin đăng');
    } finally {
      setSaving(false);
    }
  };

  const handleRenewListing = async () => {
    if (!listing?.listing_id) {
      toast.error('Chưa có tin đăng để gia hạn');
      return;
    }

    try {
      setSaving(true);
      const expiresAt = new Date(Date.now() + renewDays * 24 * 60 * 60 * 1000).toISOString();
      await listingService.updateListing(listing.listing_id, {
        ...form,
        status: 'active',
        expires_at: expiresAt,
      });
      setListing(prev => ({ ...prev, status: 'active', expires_at: expiresAt }));
      toast.success(`Đã gia hạn tin đăng ${renewDays} ngày`);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Không thể gia hạn tin đăng');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="min-h-[60vh] flex items-center justify-center"><Loader className="animate-spin text-indigo-600" /></div>;
  }

  const roomAddress = room?.address_full || room?.address || currentBuilding?.address_full || currentBuilding?.address || 'Chưa cập nhật địa chỉ';

  return (
    <div className="min-h-screen bg-[#f8fafc] px-4 py-8 md:px-8">
      <div className="mx-auto max-w-5xl">
        <button onClick={() => navigate('/landlord/listings')} className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#e2e8f0] bg-white px-4 py-2 text-sm font-medium text-[#1e293b] hover:border-indigo-200 hover:text-indigo-600 transition-colors">
          <ArrowLeft size={16} /> Quay lại danh sách tin đăng
        </button>

        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-3xl border border-[#e2e8f0] bg-white p-6 md:p-8 shadow-sm">
            <div className="mb-6">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 border border-emerald-200 mb-2">
                <Home size={13} /> {listing ? 'Chỉnh sửa tin đăng' : 'Đăng tin mới cho phòng'}
              </span>
              <h1 className="text-2xl font-black text-[#0f172a] tracking-tight">{room?.building_name || currentBuilding?.name} · Phòng {room?.room_number}</h1>
              <p className="mt-1 text-sm text-[#64748b] flex items-center gap-1">
                <MapPin size={14} className="text-gray-400 flex-shrink-0" /> {roomAddress}
              </p>

              {/* Thông tin vắn tắt từ CSDL phòng */}
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold border border-indigo-100">
                  📐 {room?.area || 0} m²
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 font-semibold border border-purple-100">
                  🏢 Tầng {room?.floor || 1}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-100">
                  💰 Giá gốc: {formatCurrency(room?.base_price)} đ/tháng
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold border border-amber-100">
                  🏷️ {room?.building_type === 'apartment' ? 'Căn hộ chung cư' : room?.building_type === 'mini_apartment' ? 'Căn hộ mini' : room?.building_type === 'house' ? 'Nhà nguyên căn' : 'Phòng trọ'}
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="mb-2 block text-sm font-semibold text-[#1e293b]">Tiêu đề tin đăng</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm(prev => ({ ...prev, title: e.target.value }))}
                  className="w-full rounded-2xl border border-[#e2e8f0] px-4 py-3 outline-none focus:border-indigo-500 font-medium text-slate-800"
                  placeholder="Nhập tiêu đề tin đăng"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-sm font-semibold text-[#1e293b]">Mô tả chi tiết</label>
                  <button
                    type="button"
                    onClick={handleAIGenerate}
                    disabled={isGeneratingAI}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:from-indigo-700 hover:to-purple-700 transition disabled:opacity-50"
                  >
                    {isGeneratingAI ? <Loader size={12} className="animate-spin" /> : <Sparkles size={12} />}
                    {isGeneratingAI ? 'AI đang viết...' : 'AI Viết mô tả'}
                  </button>
                </div>
                <textarea
                  rows={6}
                  value={form.description}
                  onChange={(e) => {
                    const desc = e.target.value;
                    setForm(prev => ({ ...prev, description: desc }));
                    if (desc.trim().length > 10) {
                      const extracted = extractFromDescription(desc, form);
                      setExtractedListingData(extracted);
                    } else {
                      setExtractedListingData({});
                    }
                  }}
                  className="w-full rounded-2xl border border-[#e2e8f0] px-4 py-3 outline-none focus:border-indigo-500 text-sm leading-relaxed"
                  placeholder="Mô tả chi tiết phòng trọ..."
                />

                {/* Giao diện xem lại và xác nhận các thông tin được trích xuất từ description */}
                {Object.keys(extractedListingData).length > 0 && (
                  <div className="mt-2.5 p-3.5 bg-indigo-50/70 border border-indigo-100 rounded-2xl">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                        <Sparkles size={13} className="text-indigo-600" />
                        AI phát hiện từ mô tả (xác nhận trước khi áp dụng):
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const updates = {};
                          if (extractedListingData.property_type) updates.property_type = extractedListingData.property_type.value;
                          if (extractedListingData.furniture_level) updates.furniture_level = extractedListingData.furniture_level.value;
                          if (extractedListingData.max_occupants) updates.max_occupants = extractedListingData.max_occupants.value;
                          if (extractedListingData.has_ac !== undefined) updates.has_ac = extractedListingData.has_ac.value;
                          if (extractedListingData.has_water_heater !== undefined) updates.has_water_heater = extractedListingData.has_water_heater.value;
                          if (extractedListingData.has_parking !== undefined) updates.has_parking = extractedListingData.has_parking.value;
                          if (extractedListingData.has_wifi !== undefined) updates.has_wifi = extractedListingData.has_wifi.value;
                          if (extractedListingData.has_balcony !== undefined) updates.has_balcony = extractedListingData.has_balcony.value;
                          if (extractedListingData.has_private_bathroom !== undefined) updates.has_private_bathroom = extractedListingData.has_private_bathroom.value;
                          setForm(prev => ({ ...prev, ...updates }));
                          setExtractedListingData({});
                          toast.success('Đã áp dụng thông tin trích xuất vào tin đăng');
                        }}
                        className="text-xs font-bold text-indigo-700 bg-white px-3 py-1 rounded-xl border border-indigo-200 shadow-xs hover:bg-indigo-600 hover:text-white transition"
                      >
                        Áp dụng vào tin đăng
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(extractedListingData).map(([key, item]) => (
                        <span key={key} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-xs font-medium text-slate-700 border border-indigo-100 shadow-2xs">
                          ✓ {item.label}: <strong className="text-indigo-900">{item.display}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Thông tin cấu trúc & Nội thất của tin đăng */}
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 rounded-2xl bg-slate-50/70 p-4 border border-slate-200/60 items-end">
                <div className="flex flex-col">
                  <label className="mb-1.5 h-5 flex items-center text-xs font-bold text-slate-700 whitespace-nowrap">Loại hình BĐS</label>
                  <select
                    value={form.property_type}
                    onChange={(e) => setForm(prev => ({ ...prev, property_type: e.target.value }))}
                    className="w-full h-10 rounded-xl border border-[#e2e8f0] bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                  >
                    {OFFICIAL_PROPERTY_TYPES.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col">
                  <label className="mb-1.5 h-5 flex items-center text-xs font-bold text-slate-700 whitespace-nowrap">Mức nội thất</label>
                  <select
                    value={form.furniture_level}
                    onChange={(e) => setForm(prev => ({ ...prev, furniture_level: e.target.value }))}
                    className="w-full h-10 rounded-xl border border-[#e2e8f0] bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                  >
                    <option value="Không nội thất">Không nội thất</option>
                    <option value="Nội thất cơ bản">Nội thất cơ bản</option>
                    <option value="Nội thất đầy đủ">Nội thất đầy đủ</option>
                  </select>
                </div>

                <div className="flex flex-col">
                  <label className="mb-1.5 h-5 flex items-center text-xs font-bold text-slate-700 whitespace-nowrap">Sức chứa tối đa</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={form.max_occupants || ''}
                    onChange={(e) => setForm(prev => ({ ...prev, max_occupants: parseInt(e.target.value) || 1 }))}
                    className="w-full h-10 rounded-xl border border-[#e2e8f0] bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                    placeholder="2 người"
                  />
                </div>

                <div className="flex flex-col">
                  <label className="mb-1.5 h-5 flex items-center text-xs font-bold text-slate-700 whitespace-nowrap">Tiền cọc (tháng)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="6"
                    value={form.deposit_months || ''}
                    onChange={(e) => {
                      const dm = parseFloat(e.target.value) || 1.0;
                      setForm(prev => ({
                        ...prev,
                        deposit_months: dm,
                        deposit_amount: Math.round(Number(prev.rent_price || 0) * dm)
                      }));
                    }}
                    className="w-full h-10 rounded-xl border border-[#e2e8f0] bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                    placeholder="1"
                  />
                </div>
              </div>

              {/* Tiện nghi cấu trúc nhanh (Toggle Badges) */}
              <div className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-2.5">
                  Đặc điểm nổi bật của phòng
                </label>
                <div className="flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, has_ac: prev.has_ac ? 0 : 1 }))}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1.5 ${
                      form.has_ac
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    ❄️ Có điều hòa
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, has_private_bathroom: prev.has_private_bathroom ? 0 : 1 }))}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1.5 ${
                      form.has_private_bathroom
                        ? 'bg-cyan-600 text-white border-cyan-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-cyan-300'
                    }`}
                  >
                    🚿 WC riêng khép kín
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, has_balcony: prev.has_balcony ? 0 : 1 }))}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1.5 ${
                      form.has_balcony
                        ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-teal-300'
                    }`}
                  >
                    🌿 Có ban công
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, has_water_heater: prev.has_water_heater ? 0 : 1 }))}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1.5 ${
                      form.has_water_heater
                        ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-amber-300'
                    }`}
                  >
                    🔥 Bình nóng lạnh
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, has_parking: prev.has_parking ? 0 : 1 }))}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1.5 ${
                      form.has_parking
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                    }`}
                  >
                    🛵 Chỗ để xe
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, has_wifi: prev.has_wifi ? 0 : 1 }))}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1.5 ${
                      form.has_wifi
                        ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-purple-300'
                    }`}
                  >
                    📶 Wifi Internet
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, has_elevator: prev.has_elevator ? 0 : 1 }))}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition-all flex items-center gap-1.5 ${
                      form.has_elevator
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    🛗 Có thang máy
                  </button>
                </div>
              </div>

              {/* Widget Gợi ý giá thuê thông minh từ dữ liệu phòng trên web */}
              <AiPriceSuggestionWidget
                initialData={{
                  address_full: roomAddress,
                  address: roomAddress,
                  district: currentBuilding?.district || room?.district,
                  ward: currentBuilding?.ward || room?.ward,
                  area: room?.area,
                  area_m2: room?.area,
                  floor: room?.floor,
                  bedrooms: room?.bedrooms,
                  bathrooms: room?.bathrooms,
                  has_ac: form.has_ac,
                  has_water_heater: form.has_water_heater,
                  has_parking: form.has_parking,
                  has_wifi: form.has_wifi,
                  has_balcony: form.has_balcony,
                  has_private_bathroom: form.has_private_bathroom,
                  has_elevator: form.has_elevator,
                  has_fingerprint: room?.has_fingerprint,
                  has_loft: room?.has_loft,
                  free_hours: room?.free_hours,
                  has_washing_machine: room?.has_washing_machine,
                  has_fridge: room?.has_fridge,
                  alley_type: room?.alley_type,
                  amenities: room?.amenities,
                  room_type: form.property_type || room?.type || 'Phòng trọ',
                  property_type: form.property_type || room?.type || 'Phòng trọ',
                  furniture_level: form.furniture_level,
                  max_occupants: form.max_occupants,
                  building_name: room?.building_name || currentBuilding?.name,
                  room_number: room?.room_number,
                  title: form.title,
                  description: form.description || room?.description,
                }}
                currentPrice={form.rent_price}
                onApplyPrice={(suggestedPrice) => {
                  setForm(prev => ({
                    ...prev,
                    rent_price: suggestedPrice,
                    deposit_amount: prev.deposit_amount === prev.rent_price ? suggestedPrice : Math.round(suggestedPrice * (prev.deposit_months || 1))
                  }));
                  toast.success(`Đã áp dụng giá gợi ý: ${formatCurrency(suggestedPrice)} đ/tháng`);
                }}
                onFeaturesChange={(key, val) => {
                  setForm(prev => ({ ...prev, [key]: val }));
                }}
              />

              <div className="grid gap-4 md:grid-cols-2 items-end">
                <div className="flex flex-col">
                  <label className="mb-2 h-5 flex items-center text-sm font-semibold text-[#1e293b] whitespace-nowrap">Giá thuê (VNĐ/tháng)</label>
                  <input
                    type="number"
                    value={form.rent_price}
                    onChange={(e) => setForm(prev => ({ ...prev, rent_price: Number(e.target.value) }))}
                    className="w-full h-12 rounded-2xl border border-[#e2e8f0] px-4 outline-none focus:border-indigo-500 font-bold text-indigo-700"
                  />
                </div>
                <div className="flex flex-col">
                  <label className="mb-2 h-5 flex items-center text-sm font-semibold text-[#1e293b] whitespace-nowrap">Tiền cọc (VNĐ)</label>
                  <input
                    type="number"
                    value={form.deposit_amount}
                    onChange={(e) => setForm(prev => ({ ...prev, deposit_amount: Number(e.target.value) }))}
                    className="w-full h-12 rounded-2xl border border-[#e2e8f0] px-4 outline-none focus:border-indigo-500 font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3 items-end">
                <div className="flex flex-col">
                  <label className="mb-2 h-5 flex items-center text-sm font-semibold text-[#1e293b] whitespace-nowrap">Giá điện (đ/kWh)</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={form.electricity_price}
                    onChange={(e) => setForm(prev => ({ ...prev, electricity_price: Number(e.target.value) }))}
                    className="w-full h-12 rounded-2xl border border-[#e2e8f0] px-4 outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex flex-col">
                  <label className="mb-2 h-5 flex items-center text-sm font-semibold text-[#1e293b] whitespace-nowrap">Giá nước (đ/m³)</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={form.water_price}
                    onChange={(e) => setForm(prev => ({ ...prev, water_price: Number(e.target.value) }))}
                    className="w-full h-12 rounded-2xl border border-[#e2e8f0] px-4 outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex flex-col">
                  <label className="mb-2 h-5 flex items-center text-sm font-semibold text-[#1e293b] whitespace-nowrap">Phí dịch vụ (đ/tháng)</label>
                  <input
                    type="number"
                    value={form.service_price}
                    onChange={(e) => setForm(prev => ({ ...prev, service_price: Number(e.target.value) }))}
                    className="w-full h-12 rounded-2xl border border-[#e2e8f0] px-4 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-[#f8fafc] p-4 text-sm text-[#475569] space-y-1 border border-slate-100">
                <p><strong>Tòa nhà:</strong> {currentBuilding?.name || room?.building_name}</p>
                <p><strong>Phòng:</strong> {room?.room_number}</p>
                <p><strong>Trạng thái phòng:</strong> {room?.status === 'available' ? 'Trống' : room?.status === 'occupied' ? 'Đã thuê' : room?.status}</p>
                <p><strong>Trạng thái tin:</strong> {listing ? (listing.status === 'active' ? 'Đang hiển thị' : 'Đã tạm dừng') : 'Chưa có tin đăng (sẽ tạo mới)'}</p>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => navigate('/landlord/listings')} className="rounded-2xl border border-[#e2e8f0] px-5 py-3 font-semibold text-[#334155] hover:border-[#cbd5e1] transition-colors">Hủy</button>
                <button disabled={!canSubmit || saving} type="submit" className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-md shadow-indigo-100">
                  {saving ? <Loader size={16} className="animate-spin" /> : null}
                  {listing ? 'Lưu tin đăng' : 'Tạo tin đăng'}
                </button>
              </div>
            </form>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl border border-[#e2e8f0] bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0f172a]"><ShieldCheck size={16} className="text-emerald-600" /> Gia hạn tin đăng</div>
              <p className="mt-2 text-sm text-[#64748b]">Gia hạn giúp tin tiếp tục hiển thị lâu hơn trên trang tìm kiếm.</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {RENEWAL_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRenewDays(opt.id)}
                    className={`rounded-2xl border px-4 py-3 text-sm font-semibold transition-colors ${renewDays === opt.id ? 'border-indigo-500 bg-indigo-50 text-indigo-600' : 'border-[#e2e8f0] text-[#334155] hover:border-indigo-200'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button onClick={handleRenewListing} disabled={!listing?.listing_id || saving} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors">
                <RotateCw size={16} /> Gia hạn tin
              </button>
              {isPremium && (
                <div className="mt-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
                  Tin đang là premium đến: {new Date(listing.premium_until).toLocaleString('vi-VN')}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-[#e2e8f0] bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0f172a]"><CalendarClock size={16} className="text-indigo-600" /> Thông tin phòng từ hệ thống</div>
              <div className="mt-4 space-y-2 text-sm text-[#475569]">
                <p><strong>Giá niêm yết:</strong> {formatCurrency(room?.base_price)} đ/tháng</p>
                <p><strong>Diện tích:</strong> {room?.area} m²</p>
                <p><strong>Tầng:</strong> {room?.floor}</p>
                <p><strong>Giá điện:</strong> {formatCurrency(room?.electricity_price || 3500)} đ/kWh</p>
                <p><strong>Giá nước:</strong> {formatCurrency(room?.water_price || 30000)} đ</p>
                <p><strong>Tiện ích:</strong> {room?.amenities ? 'Đã liên kết từ dữ liệu phòng' : 'Chưa có tiện ích'}</p>
              </div>
            </div>

            <div className="rounded-3xl border border-[#e2e8f0] bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0f172a]"><BadgePlus size={16} className="text-indigo-600" /> Các phòng khác trong tòa</div>
              <div className="mt-4 max-h-64 overflow-auto space-y-2">
                {relatedRooms.length > 0 ? relatedRooms.map(r => (
                  <button
                    key={r.room_id}
                    type="button"
                    onClick={() => navigate(`/landlord/listings/create/${r.room_id}`)}
                    className={`w-full rounded-2xl border px-4 py-3 text-left text-sm transition-colors ${String(r.room_id) === String(roomId) ? 'border-indigo-500 bg-indigo-50' : 'border-[#e2e8f0] hover:border-indigo-200'}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-[#0f172a]">Phòng {r.room_number}</span>
                      <span className="text-xs text-[#64748b]">{r.status === 'available' ? 'Trống' : r.status === 'occupied' ? 'Đã thuê' : r.status}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#64748b]">{r.area} m² · {formatCurrency(r.base_price)} đ</p>
                  </button>
                )) : <p className="text-sm text-[#64748b]">Chưa có dữ liệu phòng trong tòa này.</p>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EditListing;
