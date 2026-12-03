import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Bot,
  ArrowRight,
  Check,
  AlertCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Sliders,
  CheckCircle2,
  XCircle,
  Info,
  TrendingUp,
  TrendingDown,
  Clock,
  Zap,
  HelpCircle,
  Layers,
  AlertTriangle
} from 'lucide-react';
import aiService from '../../services/aiService';

export const ALL_DISTRICTS = [
  'Cầu Giấy', 'Đống Đa', 'Thanh Xuân', 'Nam Từ Liêm', 
  'Bắc Từ Liêm', 'Hoàng Mai', 'Hai Bà Trưng', 'Ba Đình', 
  'Tây Hồ', 'Hoàn Kiếm', 'Hà Đông', 'Long Biên',
  'Thanh Trì', 'Hoài Đức', 'Gia Lâm', 'Đông Anh'
];

// 4 loại phòng chính thức (đồng bộ với dataset huấn luyện)
export const ROOM_TYPES = ['Phòng trọ', 'Nhà nguyên căn', 'Căn hộ chung cư', 'Căn hộ mini'];
export const FURNITURE_LEVELS = ['Nội thất đầy đủ', 'Nội thất cơ bản', 'Không nội thất'];

const formatVND = (num) => new Intl.NumberFormat('vi-VN').format(Number(num || 0));

/**
 * Chuẩn hóa chuỗi so sánh không dấu
 */
const removeDiacritics = (str = '') => {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Phân tích trích xuất thông minh tất cả 10 đặc trưng từ mọi nguồn:
 * address, address_full, district, amenities, title, description, area, floor, type...
 */
export const parseRoomFeatures = (data = {}) => {
  if (!data) data = {};

  // Ghép toàn bộ văn bản để tìm kiếm ngữ nghĩa
  const allText = [
    data.district,
    data.address,
    data.address_full,
    data.location,
    data.building_name,
    data.title,
    data.description,
  ].filter(Boolean).join(' ');
  const normText = removeDiacritics(allText);

  // 1. QUẬN / HUYỆN (Ưu tiên district từ CSDL nếu có)
  let detectedDistrict = data.district && ALL_DISTRICTS.includes(data.district)
    ? data.district
    : undefined;
  if (!detectedDistrict) {
    for (const d of ALL_DISTRICTS) {
      const dNorm = removeDiacritics(d);
      if (normText.includes(dNorm)) {
        detectedDistrict = d;
        break;
      }
    }
  }

  // 1.1. PHƯỜNG / XÃ (Ưu tiên ward từ CSDL nếu có, hoặc trích xuất từ văn bản/địa chỉ)
  let detectedWard = data.ward || undefined;
  if (!detectedWard) {
    const wardMatch = allText.match(/(?:phường|p\.|xã)\s+([^,]+)/i);
    if (wardMatch && wardMatch[1]) {
      detectedWard = 'Phường ' + wardMatch[1].trim();
    }
  }

  // 2. PHÂN TÍCH TIỆN ÍCH (amenities)
  let rawAmenities = data.amenities || [];
  if (typeof rawAmenities === 'string') {
    try {
      rawAmenities = JSON.parse(rawAmenities);
    } catch {
      rawAmenities = [];
    }
  }

  let amenityTokens = [];
  if (Array.isArray(rawAmenities)) {
    amenityTokens = rawAmenities.map(item => (typeof item === 'string' ? item : JSON.stringify(item)));
  } else if (typeof rawAmenities === 'object' && rawAmenities !== null) {
    Object.entries(rawAmenities).forEach(([k, v]) => {
      const isTrue = v === true || v === 1 || (v && typeof v === 'object' && v.verified !== false);
      if (isTrue) {
        amenityTokens.push(k);
        if (typeof v === 'string') amenityTokens.push(v);
        if (v?.name) amenityTokens.push(v.name);
      }
    });
  }
  const amenityStr = removeDiacritics(amenityTokens.join(' '));
  const fullSearchStr = `${normText} ${amenityStr}`;

  // 3. ĐIỀU HÒA (Ưu tiên trường has_ac có sẵn)
  let hasAc = false;
  if (data.has_ac !== undefined && data.has_ac !== null && data.has_ac !== '') {
    hasAc = Boolean(Number(data.has_ac));
  } else {
    hasAc = (
      fullSearchStr.includes('dieu hoa') ||
      fullSearchStr.includes('may lanh') ||
      fullSearchStr.includes('air_conditioner') ||
      fullSearchStr.includes('air conditioner') ||
      /\b(ac|dhk)\b/i.test(fullSearchStr)
    );
  }

  // 4. BÌNH NÓNG LẠNH (Ưu tiên has_water_heater có sẵn)
  let hasWaterHeater = false;
  if (data.has_water_heater !== undefined && data.has_water_heater !== null && data.has_water_heater !== '') {
    hasWaterHeater = Boolean(Number(data.has_water_heater));
  } else {
    hasWaterHeater = (
      fullSearchStr.includes('nong lanh') ||
      fullSearchStr.includes('binh nong lanh') ||
      fullSearchStr.includes('nuoc nong') ||
      fullSearchStr.includes('water_heater') ||
      fullSearchStr.includes('water heater') ||
      fullSearchStr.includes('hot_water') ||
      fullSearchStr.includes('hot water') ||
      /\b(nl|binh nl)\b/i.test(fullSearchStr)
    );
  }

  // 5. WIFI / INTERNET (Ưu tiên has_wifi có sẵn)
  let hasWifi = false;
  if (data.has_wifi !== undefined && data.has_wifi !== null && data.has_wifi !== '') {
    hasWifi = Boolean(Number(data.has_wifi));
  } else {
    hasWifi = (
      fullSearchStr.includes('wifi') ||
      fullSearchStr.includes('wi-fi') ||
      fullSearchStr.includes('internet') ||
      fullSearchStr.includes('mang') ||
      fullSearchStr.includes('cap quang')
    );
  }

  // 6. CHỖ ĐỂ XE (Ưu tiên has_parking có sẵn)
  let hasParking = false;
  if (data.has_parking !== undefined && data.has_parking !== null && data.has_parking !== '') {
    hasParking = Boolean(Number(data.has_parking));
  } else {
    hasParking = (
      fullSearchStr.includes('de xe') ||
      fullSearchStr.includes('cho de xe') ||
      fullSearchStr.includes('bai xe') ||
      fullSearchStr.includes('ham xe') ||
      fullSearchStr.includes('gui xe') ||
      fullSearchStr.includes('nha xe') ||
      fullSearchStr.includes('parking')
    );
  }

  // 6b. BAN CÔNG (Ưu tiên has_balcony có sẵn)
  let hasBalcony = false;
  if (data.has_balcony !== undefined && data.has_balcony !== null && data.has_balcony !== '') {
    hasBalcony = Boolean(Number(data.has_balcony));
  } else {
    hasBalcony = (
      fullSearchStr.includes('ban cong') ||
      fullSearchStr.includes('balcony') ||
      fullSearchStr.includes('lo gia')
    );
  }

  // 6c. WC RIÊNG (Ưu tiên has_private_bathroom có sẵn)
  let hasPrivateBathroom = false;
  if (data.has_private_bathroom !== undefined && data.has_private_bathroom !== null && data.has_private_bathroom !== '') {
    hasPrivateBathroom = Boolean(Number(data.has_private_bathroom));
  } else {
    hasPrivateBathroom = (
      fullSearchStr.includes('wc rieng') ||
      fullSearchStr.includes('ve sinh rieng') ||
      fullSearchStr.includes('khep kin') ||
      fullSearchStr.includes('toilet rieng')
    );
  }

  // 6d. THANG MÁY (Ưu tiên has_elevator có sẵn hoặc từ tòa nhà)
  let hasElevator = false;
  if (data.has_elevator !== undefined && data.has_elevator !== null && data.has_elevator !== '') {
    hasElevator = Boolean(Number(data.has_elevator));
  } else if (data.building_has_elevator !== undefined && data.building_has_elevator !== null && data.building_has_elevator !== '') {
    hasElevator = Boolean(Number(data.building_has_elevator));
  } else {
    hasElevator = (
      fullSearchStr.includes('thang may') ||
      fullSearchStr.includes('elevator') ||
      fullSearchStr.includes('lift')
    );
  }

  // 7. MỨC ĐỘ NỘI THẤT
  let furniture = 'Nội thất cơ bản';
  const hasBed = fullSearchStr.includes('giuong') || fullSearchStr.includes('bed');
  const hasWardrobe = fullSearchStr.includes('tu quan ao') || fullSearchStr.includes('tu ao') || fullSearchStr.includes('wardrobe');
  const hasFridge = fullSearchStr.includes('tu lanh') || fullSearchStr.includes('fridge');
  const isFullFurniture = (
    fullSearchStr.includes('full noi that') ||
    fullSearchStr.includes('day du noi that') ||
    fullSearchStr.includes('full do') ||
    fullSearchStr.includes('du do') ||
    (hasBed && hasWardrobe && (hasFridge || hasAc))
  );
  const isEmptyRoom = (
    fullSearchStr.includes('phong trong') ||
    fullSearchStr.includes('khong noi that') ||
    fullSearchStr.includes('khong do') ||
    fullSearchStr.includes('nha trong') ||
    (!hasAc && !hasBed && !hasWardrobe && !hasFridge)
  );

  if (data.furniture_level && FURNITURE_LEVELS.includes(data.furniture_level)) {
    furniture = data.furniture_level;
  } else if (isFullFurniture) {
    furniture = 'Nội thất đầy đủ';
  } else if (isEmptyRoom) {
    furniture = 'Không nội thất';
  } else {
    furniture = 'Nội thất cơ bản';
  }

  // 8. DIỆN TÍCH (m²)
  let area = parseFloat(data.area || data.area_m2);
  if (!area || isNaN(area) || area <= 0) {
    const areaMatch = allText.match(/(?:diện\s*tích|dt|rộng|phòng)?\s*(\d+(?:[.,]\d+)?)\s*(?:m2|m²)/i);
    area = areaMatch ? parseFloat(areaMatch[1].replace(',', '.')) : undefined;
  }
  if (area !== undefined) {
    area = Math.max(10, Math.min(Math.round(area), 150));
  }

  // 9. TẦNG
  let floor = parseInt(data.floor);
  if (!floor || isNaN(floor) || floor <= 0) {
    const floorMatch = allText.match(/(?:tầng|lầu)\s*(\d+)/i);
    floor = floorMatch ? parseInt(floorMatch[1]) : undefined;
  }
  if (floor !== undefined) {
    floor = Math.max(1, Math.min(floor, 30));
  }

  // 10. LOẠI PHÒNG - đồng bộ với 4 loại chính thức
  let roomType = 'Phòng trọ';
  const rawType = String(data.room_type || data.building_type || data.type || '').toLowerCase();

  // Nhà nguyên căn
  if (rawType === 'house' || rawType === 'nha nguyen can' || rawType === 'nhà nguyên căn' ||
      fullSearchStr.includes('nha nguyen can') || fullSearchStr.includes('nguyen can')) {
    roomType = 'Nhà nguyên căn';
  // Căn hộ chung cư (phân biệt với mini)
  } else if ((rawType === 'apartment' || rawType === 'can ho chung cu' || rawType === 'chung cu') &&
             !rawType.includes('mini') &&
             !fullSearchStr.includes('mini') && !fullSearchStr.includes('ccmn')) {
    roomType = 'Căn hộ chung cư';
  // Căn hộ mini / Chung cư mini
  } else if (rawType.includes('mini') || rawType === 'mini_apartment' || rawType === 'ccmn' ||
             rawType === 'can ho mini' || rawType === 'chung cu mini' ||
             fullSearchStr.includes('ccmn') || fullSearchStr.includes('mini apartment') ||
             fullSearchStr.includes('chung cu mini') || fullSearchStr.includes('can ho mini') ||
             // Căn hộ dịch vụ -> ánh xạ về Căn hộ mini (gần nhất về profile giá)
             rawType === 'serviced' || rawType === 'can ho dich vu' || rawType === 'chdv' ||
             fullSearchStr.includes('can ho dich vu') || fullSearchStr.includes('chdv')) {
    roomType = 'Căn hộ mini';
  // Homestay -> Phòng trọ
  } else if (rawType === 'homestay' || fullSearchStr.includes('homestay')) {
    roomType = 'Phòng trọ';
  // Đã là 4 loại chuẩn
  } else if (data.room_type && ROOM_TYPES.includes(data.room_type)) {
    roomType = data.room_type;
  }

  // 11. SỐ NGƯỜI Ở TỐI ĐA
  let occupants = parseInt(data.max_occupants);
  if (!occupants || isNaN(occupants)) {
    occupants = undefined;
  }

  // 12. CÁC ĐẶC TRƯNG MỞ RỘNG V5 (TỰ ĐỘNG BÓC TỪ TIÊU ĐỀ / MÔ TẢ / TIỆN ÍCH - KHÔNG BẮT NHẬP THÊM)
  const detectBool = (explicit, keywords) => {
    if (explicit !== undefined && explicit !== null && explicit !== '') {
      return Boolean(Number(explicit)) ? 1 : 0;
    }
    return keywords.some(k => fullSearchStr.includes(k)) ? 1 : undefined;
  };

  const hasFingerprint = detectBool(data.has_fingerprint, ['van tay', 'the tu', 'khoa tu', 'fingerprint']);
  const hasLoft = detectBool(data.has_loft, ['gac xep', 'gac lung', 'gac duc', 'loft', 'mezzanine']);
  const freeHours = detectBool(data.free_hours, ['gio giac tu do', 'gio tu do', 'khong chung chu', '24/24', '24/7']);
  const hasWashingMachine = detectBool(data.has_washing_machine, ['may giat', 'washing']);
  const hasFridgeFlag = detectBool(data.has_fridge, ['tu lanh', 'fridge']);

  let alleyType = data.alley_type || 'unknown';
  if (!data.alley_type || data.alley_type === 'unknown') {
    if (fullSearchStr.includes('mat pho') || fullSearchStr.includes('mat duong lon') || fullSearchStr.includes('mat tien')) {
      alleyType = 'Mặt phố';
    } else if (fullSearchStr.includes('o to') || fullSearchStr.includes('oto') || fullSearchStr.includes('xe hoi')) {
      alleyType = 'Ngõ ô tô';
    } else if (fullSearchStr.includes('ba gac') || fullSearchStr.includes('ngo rong')) {
      alleyType = 'Ngõ ba gác';
    } else if (fullSearchStr.includes('ngo xe may') || fullSearchStr.includes('ngach')) {
      alleyType = 'Ngõ xe máy';
    }
  }

  return {
    district: detectedDistrict,
    area_m2: area,
    room_type: roomType,
    furniture_level: furniture,
    max_occupants: occupants,
    has_ac: hasAc ? 1 : 0,
    has_water_heater: hasWaterHeater ? 1 : 0,
    has_parking: hasParking ? 1 : 0,
    has_wifi: hasWifi ? 1 : 0,
    floor: floor,
    has_elevator: hasElevator ? 1 : 0,
    has_balcony: hasBalcony ? 1 : 0,
    has_private_bathroom: hasPrivateBathroom ? 1 : 0,
    // Extended features for V5.1 Split model synchronization
    bedrooms: data.bedrooms !== undefined && data.bedrooms !== '' ? Number(data.bedrooms) : undefined,
    bathrooms: data.bathrooms !== undefined && data.bathrooms !== '' ? Number(data.bathrooms) : undefined,
    ward: detectedWard || undefined,
    total_floors: data.total_floors ? Number(data.total_floors) : undefined,
    has_fingerprint: hasFingerprint,
    has_loft: hasLoft,
    free_hours: freeHours,
    has_washing_machine: hasWashingMachine,
    has_fridge: hasFridgeFlag,
    alley_type: alleyType,
    title: data.title || '',
    description: data.description || '',
  };
};

/**
 * Widget Gợi ý giá thuê phòng bằng Machine Learning (CatBoost)
 */
const AiPriceSuggestionWidget = ({
  initialData = {},
  currentPrice = 0,
  onApplyPrice,
  onFeaturesChange,
  className = ''
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showXai, setShowXai] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notReadyInfo, setNotReadyInfo] = useState(null);
  const [result, setResult] = useState(null);
  const [applied, setApplied] = useState(false);

  // Dữ liệu đặc trưng đưa vào mô hình ML
  const [features, setFeatures] = useState(() => parseRoomFeatures(initialData));

  // Tự động đồng bộ và đọc thông tin chính xác mỗi khi initialData thay đổi
  useEffect(() => {
    if (!initialData) return;
    const extracted = parseRoomFeatures(initialData);
    setFeatures(extracted);
  }, [
    initialData?.address,
    initialData?.address_full,
    initialData?.district,
    initialData?.ward,
    initialData?.area,
    initialData?.area_m2,
    initialData?.floor,
    initialData?.bedrooms,
    initialData?.bathrooms,
    initialData?.max_occupants,
    initialData?.furniture_level,
    initialData?.has_ac,
    initialData?.has_water_heater,
    initialData?.has_parking,
    initialData?.has_wifi,
    initialData?.has_balcony,
    initialData?.has_private_bathroom,
    initialData?.has_elevator,
    initialData?.has_fingerprint,
    initialData?.has_loft,
    initialData?.free_hours,
    initialData?.has_washing_machine,
    initialData?.has_fridge,
    initialData?.alley_type,
    initialData?.title,
    initialData?.description,
    initialData?.room_type,
    initialData?.building_type,
    initialData?.type,
    JSON.stringify(initialData?.amenities || {})
  ]);

  // Gọi API dự đoán giá V6
  const handlePredictPrice = async () => {
    try {
      setLoading(true);
      setError(null);
      setNotReadyInfo(null);
      setResult(null);
      setApplied(false);

      const payload = Object.fromEntries(Object.entries({
        district: features.district,
        area_m2: features.area_m2 !== undefined ? Number(features.area_m2) : undefined,
        room_type: features.room_type,
        furniture_level: features.furniture_level,
        has_ac: features.has_ac,
        has_water_heater: features.has_water_heater,
        has_parking: features.has_parking,
        has_wifi: features.has_wifi,
        floor: features.floor !== undefined ? Number(features.floor) : undefined,
        max_occupants: features.max_occupants !== undefined ? Number(features.max_occupants) : undefined,
        bedrooms: features.bedrooms !== undefined ? Number(features.bedrooms) : undefined,
        bathrooms: features.bathrooms !== undefined ? Number(features.bathrooms) : undefined,
        has_elevator: features.has_elevator,
        has_balcony: features.has_balcony,
        has_private_bathroom: features.has_private_bathroom,
        ward: features.ward,
        total_floors: features.total_floors !== undefined ? Number(features.total_floors) : undefined,
        has_fingerprint: features.has_fingerprint,
        has_loft: features.has_loft,
        free_hours: features.free_hours,
        has_washing_machine: features.has_washing_machine,
        has_fridge: features.has_fridge,
        alley_type: features.alley_type,
        title: features.title || '',
        description: features.description || '',
      }).filter(([, value]) => value !== undefined && !Number.isNaN(value)));

      const res = await aiService.predictPrice(payload);
      setResult(res);
    } catch (err) {
      console.error('Lỗi khi gợi ý giá:', err);
      const errData = err.response?.data;
      if (errData?.error_code === 'SEGMENT_NOT_READY') {
        setNotReadyInfo({
          segment: errData.segment || features.room_type,
          readiness: errData.readiness || 'NOT_READY',
          message: errData.message || 'Phân khúc này đang được kiểm định và tạm thời chưa hỗ trợ gợi ý giá AI.',
        });
      } else {
        const msg = errData?.message || errData?.detail || err.message || 'Không thể kết nối đến dịch vụ AI';
        setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
      }
    } finally {
      setLoading(false);
    }
  };

  // Hàm bật/tắt nhanh đặc trưng và đồng bộ ngược lên form cha nếu có
  const handleToggleFeature = (key) => {
    const newVal = features[key] === 1 ? 0 : 1;
    setFeatures(prev => ({ ...prev, [key]: newVal }));
    if (onFeaturesChange) {
      onFeaturesChange(key, newVal);
    }
  };

  // Áp dụng giá vào form
  const handleApply = () => {
    const finalPrice = result?.predicted_price_vnd ?? result?.predicted_price;
    if (!finalPrice) return;
    if (onApplyPrice) {
      onApplyPrice(finalPrice);
      setApplied(true);
    }
  };

  const finalPrice = result?.predicted_price_vnd ?? result?.predicted_price ?? 0;
  const lowPrice = result?.price_range?.low ?? result?.suggested_range?.min_price ?? 0;
  const highPrice = result?.price_range?.high ?? result?.suggested_range?.max_price ?? 0;
  const explanation = result?.explanation;

  // Tính toán chỉ số thanh khoản thị trường khi chủ nhà đã nhập giá
  const numCurrentPrice = Number(currentPrice || 0);
  let liquidityStatus = null;
  if (result && numCurrentPrice > 0) {
    const diff = numCurrentPrice - finalPrice;
    const diffPct = Math.round((diff / finalPrice) * 100);

    if (numCurrentPrice > highPrice * 1.15) {
      liquidityStatus = {
        level: 'slow',
        badge: 'Thanh khoản chậm / Khó cho thuê',
        diffPct,
        days: '30 - 45+ ngày',
        message: `Giá bạn đặt (${formatVND(numCurrentPrice)} đ) đang cao hơn ${diffPct}% so với mức giá đề xuất của AI. Phòng có thể mất nhiều thời gian tìm khách hoặc bạn nên trang bị thêm tiện ích cao cấp để tương xứng với mức giá.`,
        advice: `Khuyến nghị: Hạ giá về khoảng ${formatVND(highPrice)} đ để tiếp cận lượng khách thuê đông đảo hơn.`
      };
    } else if (numCurrentPrice > highPrice) {
      liquidityStatus = {
        level: 'moderate',
        badge: 'Cân nhắc giảm giá nhẹ',
        diffPct,
        days: '15 - 30 ngày',
        message: `Giá đang cao hơn dải khuyến nghị thị trường (+${diffPct}%). Bạn vẫn có thể tìm được khách nếu phòng ở vị trí đẹp hoặc mới xây.`,
        advice: `Khuyến nghị: Mức giá ${formatVND(finalPrice)} đ sẽ tối ưu hóa tốc độ lấp đầy phòng.`
      };
    } else if (numCurrentPrice >= lowPrice) {
      liquidityStatus = {
        level: 'optimal',
        badge: 'Giá tối ưu thị trường',
        diffPct,
        days: '7 - 14 ngày',
        message: `Mức giá rất cân bằng với mặt bằng khu vực ${features.district} và tiện nghi hiện tại. Dự kiến phòng sẽ có khách liên hệ sớm!`,
        advice: 'Khuyến nghị: Giữ nguyên mức giá này để ký hợp đồng nhanh.'
      };
    } else {
      liquidityStatus = {
        level: 'fast',
        badge: 'Cho thuê siêu tốc (< 7 ngày)',
        diffPct,
        days: '3 - 7 ngày',
        message: `Giá đặt đang thấp hơn sàn thị trường ${Math.abs(diffPct)}%. Phòng sẽ có rất nhiều khách hỏi thuê ngay trong tuần đầu.`,
        advice: `Gợi ý: Bạn có thể tăng giá lên ${formatVND(lowPrice)} đ để tối đa hóa lợi nhuận mà vẫn đảm bảo cho thuê nhanh.`
      };
    }
  }

  return (
    <div className={`rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50/50 via-white to-purple-50/30 p-5 shadow-sm ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200">
            <Sparkles size={16} />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              AI Gợi ý giá thuê
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                {result?.model_info?.model_version ? `${result.model_info.model_version.toUpperCase()} · ${result.model_info.algorithm || 'ML'}` : 'V6 ML'}
              </span>
            </h4>
            <p className="text-xs text-slate-500">Ước tính theo thông số phòng</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
        >
          <Sliders size={13} />
          {showAdvanced ? 'Thu gọn' : 'Tùy chỉnh'}
          {showAdvanced ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {/* Tóm tắt các đặc trưng đã nhận diện từ phòng */}
      <div className="mb-4">
        <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
          Thông số phòng nhận diện:
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700 font-medium">
            📍 {features.ward ? `${features.ward}, ${features.district}` : features.district}
          </span>
          <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700 font-medium">
            📐 {features.area_m2} m²
          </span>
          <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700 font-medium">
            🏢 Tầng {features.floor}
          </span>
          <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700 font-medium">
            🛋 {features.furniture_level}
          </span>

          {/* Quick Toggle: Điều hòa */}
          <button
            type="button"
            onClick={() => handleToggleFeature('has_ac')}
            className={`rounded-lg border px-2.5 py-1 font-medium transition-all flex items-center gap-1 ${
              features.has_ac === 1
                ? 'bg-blue-50 border-blue-200 text-blue-700 font-bold'
                : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
            }`}
            title="Bấm để bật/tắt Điều hòa"
          >
            <span>❄️ Điều hòa:</span>
            <span>{features.has_ac === 1 ? 'Có' : 'Không'}</span>
          </button>

          {/* Quick Toggle: WC riêng */}
          <button
            type="button"
            onClick={() => handleToggleFeature('has_private_bathroom')}
            className={`rounded-lg border px-2.5 py-1 font-medium transition-all flex items-center gap-1 ${
              features.has_private_bathroom === 1
                ? 'bg-cyan-50 border-cyan-200 text-cyan-700 font-bold'
                : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
            }`}
            title="Bấm để bật/tắt WC riêng"
          >
            <span>🚿 WC riêng:</span>
            <span>{features.has_private_bathroom === 1 ? 'Có' : 'Không'}</span>
          </button>

          {/* Quick Toggle: Ban công */}
          <button
            type="button"
            onClick={() => handleToggleFeature('has_balcony')}
            className={`rounded-lg border px-2.5 py-1 font-medium transition-all flex items-center gap-1 ${
              features.has_balcony === 1
                ? 'bg-teal-50 border-teal-200 text-teal-700 font-bold'
                : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
            }`}
            title="Bấm để bật/tắt Ban công"
          >
            <span>🌿 Ban công:</span>
            <span>{features.has_balcony === 1 ? 'Có' : 'Không'}</span>
          </button>

          {/* Quick Toggle: Bình nóng lạnh */}
          <button
            type="button"
            onClick={() => handleToggleFeature('has_water_heater')}
            className={`rounded-lg border px-2.5 py-1 font-medium transition-all flex items-center gap-1 ${
              features.has_water_heater === 1
                ? 'bg-amber-50 border-amber-200 text-amber-700 font-bold'
                : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
            }`}
            title="Bấm để bật/tắt Bình nóng lạnh"
          >
            <span>🔥 Nóng lạnh:</span>
            <span>{features.has_water_heater === 1 ? 'Có' : 'Không'}</span>
          </button>

          {/* Quick Toggle: Chỗ để xe */}
          <button
            type="button"
            onClick={() => handleToggleFeature('has_parking')}
            className={`rounded-lg border px-2.5 py-1 font-medium transition-all flex items-center gap-1 ${
              features.has_parking === 1
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 font-bold'
                : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
            }`}
            title="Bấm để bật/tắt Chỗ để xe"
          >
            <span>🏍️ Để xe:</span>
            <span>{features.has_parking === 1 ? 'Có' : 'Không'}</span>
          </button>

          {/* Quick Toggle: Thang máy */}
          <button
            type="button"
            onClick={() => handleToggleFeature('has_elevator')}
            className={`rounded-lg border px-2.5 py-1 font-medium transition-all flex items-center gap-1 ${
              features.has_elevator === 1
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700 font-bold'
                : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
            }`}
            title="Bấm để bật/tắt Thang máy"
          >
            <span>🛗 Thang máy:</span>
            <span>{features.has_elevator === 1 ? 'Có' : 'Không'}</span>
          </button>

          {/* Quick Toggle: Wifi */}
          <button
            type="button"
            onClick={() => handleToggleFeature('has_wifi')}
            className={`rounded-lg border px-2.5 py-1 font-medium transition-all flex items-center gap-1 ${
              features.has_wifi === 1
                ? 'bg-purple-50 border-purple-200 text-purple-700 font-bold'
                : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
            }`}
            title="Bấm để bật/tắt Wifi"
          >
            <span>📶 Wifi:</span>
            <span>{features.has_wifi === 1 ? 'Có' : 'Không'}</span>
          </button>
        </div>
      </div>

      {/* Bảng chỉnh sửa thông số đầu vào chi tiết */}
      {showAdvanced && (
        <div className="mb-4 rounded-2xl border border-indigo-100 bg-white p-4 text-xs space-y-3">
          <p className="font-semibold text-slate-700">Chỉnh sửa thông số mô hình CatBoost (10 đặc trưng):</p>
          
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-500 mb-1 font-medium">Khu vực / Quận (Hà Nội)</label>
              <select
                value={features.district}
                onChange={(e) => setFeatures(f => ({ ...f, district: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
              >
                {ALL_DISTRICTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1 font-medium">Phường / Xã (chi tiết)</label>
              <input
                type="text"
                placeholder="VD: Phường Dịch Vọng Hậu"
                value={features.ward || ''}
                onChange={(e) => setFeatures(f => ({ ...f, ward: e.target.value || undefined }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1 font-medium">Loại phòng</label>
              <select
                value={features.room_type}
                onChange={(e) => setFeatures(f => ({ ...f, room_type: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
              >
                {ROOM_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1 font-medium">Mức nội thất</label>
              <select
                value={features.furniture_level}
                onChange={(e) => setFeatures(f => ({ ...f, furniture_level: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
              >
                {FURNITURE_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1 font-medium">Diện tích (m²)</label>
              <input
                type="number"
                min="5"
                max="200"
                value={features.area_m2}
                onChange={(e) => setFeatures(f => ({ ...f, area_m2: Number(e.target.value) }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1 font-medium">Tầng</label>
              <input
                type="number"
                min="1"
                max="50"
                value={features.floor}
                onChange={(e) => setFeatures(f => ({ ...f, floor: Number(e.target.value) }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1 font-medium">Số người ở tối đa</label>
              <input
                type="number"
                min="1"
                max="10"
                value={features.max_occupants}
                onChange={(e) => setFeatures(f => ({ ...f, max_occupants: Number(e.target.value) }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1 font-medium">Thang máy</label>
              <select
                value={features.has_elevator === 1 ? '1' : '0'}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setFeatures(f => ({ ...f, has_elevator: val }));
                  if (onFeaturesChange) onFeaturesChange('has_elevator', val);
                }}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-indigo-500 font-semibold text-slate-700"
              >
                <option value="1">🛗 Có thang máy</option>
                <option value="0">Không có thang máy</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1 font-medium">Vị trí ngõ / đường</label>
              <select
                value={features.alley_type || 'unknown'}
                onChange={(e) => {
                  const val = e.target.value;
                  setFeatures(f => ({ ...f, alley_type: val }));
                  if (onFeaturesChange) onFeaturesChange('alley_type', val);
                }}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-indigo-500 font-semibold text-slate-700"
              >
                <option value="unknown">Tự động nhận diện từ mô tả</option>
                <option value="Mặt phố">Mặt phố / Mặt tiền</option>
                <option value="Ngõ ô tô">Ngõ ô tô</option>
                <option value="Ngõ ba gác">Ngõ ba gác / Ngõ rộng</option>
                <option value="Ngõ xe máy">Ngõ xe máy / Ngách</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <p className="text-[11px] font-medium text-slate-500 mb-2">Tiện ích mở rộng (tự nhận diện từ tiêu đề/mô tả — bấm để chỉnh nhanh):</p>
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'has_loft', label: 'Gác xép / Gác lửng' },
                { key: 'has_fingerprint', label: 'Khóa vân tay / Thẻ từ' },
                { key: 'free_hours', label: 'Giờ giấc tự do' },
                { key: 'has_washing_machine', label: 'Máy giặt' },
                { key: 'has_fridge', label: 'Tủ lạnh' },
              ].map((item) => {
                const active = features[item.key] === 1;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleToggleFeature(item.key)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                      active
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Nút kích hoạt gợi ý */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handlePredictPrice}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-all disabled:opacity-50"
        >
          {loading ? (
            <>
              <RefreshCw size={14} className="animate-spin" />
              Đang tính toán giá...
            </>
          ) : (
            <>
              <Bot size={14} />
              {result ? 'Tính lại giá gợi ý' : 'Tính giá gợi ý bằng AI'}
            </>
          )}
        </button>

        {currentPrice > 0 && (
          <span className="text-xs text-slate-500">
            Giá hiện tại: <strong className="text-slate-700">{formatVND(currentPrice)} đ/tháng</strong>
          </span>
        )}
      </div>

      {/* Hiển thị thông báo phân khúc chưa sẵn sàng (NOT_READY) */}
      {notReadyInfo && (
        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600" />
          <div>
            <p className="font-bold">
              Gợi ý giá AI tạm thời chưa khả dụng cho phân khúc "{notReadyInfo.segment}"
            </p>
            <p className="mt-1 text-amber-800 leading-relaxed">{notReadyInfo.message}</p>
            <p className="mt-1.5 text-[11px] font-medium text-amber-700">
              Bạn vẫn có thể tự nhập giá thuê mong muốn và tiếp tục lưu tin đăng bình thường.
            </p>
          </div>
        </div>
      )}

      {/* Hiển thị lỗi */}
      {error && (
        <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-500" />
          <div>
            <p className="font-semibold">Không thể lấy gợi ý giá AI</p>
            <p className="text-red-600">{error}</p>
          </div>
        </div>
      )}

      {/* Hiển thị kết quả gợi ý */}
      {result && (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 animate-in fade-in duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                Giá gợi ý tối ưu ({result.model_info?.model_name || 'Smart PropTech V6'}):
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-black text-emerald-700">
                  {formatVND(finalPrice)} <span className="text-sm font-semibold">VNĐ/tháng</span>
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Khoảng giá tham khảo (không phải khoảng tin cậy đã hiệu chỉnh):{' '}
                <strong className="text-slate-800">
                  {formatVND(lowPrice)} - {formatVND(highPrice)} đ
                </strong>
              </p>
            </div>

            {/* Nút Áp dụng giá */}
            <div className="shrink-0">
              <button
                type="button"
                onClick={handleApply}
                disabled={applied}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold shadow-sm transition-all ${
                  applied
                    ? 'bg-emerald-600 text-white cursor-default'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white hover:shadow-md'
                }`}
              >
                {applied ? (
                  <>
                    <Check size={14} />
                    Đã áp dụng vào tin đăng
                  </>
                ) : (
                  <>
                    <ArrowRight size={14} />
                    Áp dụng giá này
                  </>
                )}
              </button>
            </div>
          </div>

          {/* CẢNH BÁO TÍNH THANH KHOẢN THỊ TRƯỜNG */}
          {liquidityStatus && (
            <div className={`mt-3.5 rounded-2xl border p-3.5 text-xs transition-all ${
              liquidityStatus.level === 'slow'
                ? 'border-rose-200 bg-rose-50/90 text-rose-950'
                : liquidityStatus.level === 'moderate'
                ? 'border-amber-200 bg-amber-50/90 text-amber-950'
                : liquidityStatus.level === 'optimal'
                ? 'border-emerald-200 bg-white/90 text-emerald-950'
                : 'border-indigo-200 bg-indigo-50/90 text-indigo-950'
            }`}>
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5 font-bold">
                  {liquidityStatus.level === 'slow' && <AlertTriangle size={15} className="text-rose-600 shrink-0" />}
                  {liquidityStatus.level === 'moderate' && <Clock size={15} className="text-amber-600 shrink-0" />}
                  {liquidityStatus.level === 'optimal' && <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />}
                  {liquidityStatus.level === 'fast' && <Zap size={15} className="text-indigo-600 shrink-0" />}
                  <span>{liquidityStatus.badge}</span>
                </div>
                <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-semibold border border-current shadow-2xs">
                  ⏱ Dự kiến chốt: {liquidityStatus.days}
                </span>
              </div>
              <p className="leading-relaxed opacity-90">{liquidityStatus.message}</p>
              <p className="mt-1 font-semibold text-[11px] underline underline-offset-2">{liquidityStatus.advice}</p>
            </div>
          )}

          {/* PHÂN TÍCH XAI (EXPLAINABLE AI) BÓC TÁCH CÁC YẾU TỐ CẤU THÀNH GIÁ */}
          {explanation && (
            <div className="mt-3.5 rounded-2xl border border-indigo-100 bg-white p-3.5 text-xs shadow-2xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Layers size={15} className="text-indigo-600 shrink-0" />
                  <span className="font-bold text-slate-800">
                    Phân tích bóc tách cấu thành giá (Explainable AI - SHAP)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowXai(!showXai)}
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-0.5 cursor-pointer"
                >
                  {showXai ? 'Thu gọn' : 'Xem chi tiết'}
                  {showXai ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
              </div>

              {/* Tóm tắt ngôn ngữ tự nhiên */}
              {explanation.summary_text && (
                <p className="mt-2 text-[11.5px] text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100 leading-relaxed">
                  💡 <strong className="text-slate-800">Đánh giá nhanh:</strong> {explanation.summary_text}
                </p>
              )}

              {/* Các yếu tố tác động chính (Top Factors) */}
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* Top yếu tố cộng giá */}
                {explanation.top_positive_factors?.length > 0 && (
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-2.5">
                    <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-800 mb-1.5">
                      <TrendingUp size={13} className="text-emerald-600" />
                      <span>Yếu tố làm TĂNG giá (+):</span>
                    </div>
                    <div className="space-y-1 text-[11px]">
                      {explanation.top_positive_factors.map((f, i) => (
                        <div key={i} className="flex items-center justify-between gap-1">
                          <span className="text-slate-700 truncate">{f.feature_name}</span>
                          <span className="font-bold text-emerald-700 bg-white px-1.5 py-0.5 rounded border border-emerald-200 shrink-0 text-[10.5px]">
                            {f.impact_vnd_display} ({f.impact_pct > 0 ? `+${f.impact_pct}%` : `${f.impact_pct}%`})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Top yếu tố trừ giá */}
                {explanation.top_negative_factors?.length > 0 && (
                  <div className="rounded-xl bg-rose-50/70 border border-rose-100 p-2.5">
                    <div className="flex items-center gap-1 text-[11px] font-bold text-rose-800 mb-1.5">
                      <TrendingDown size={13} className="text-rose-600" />
                      <span>Yếu tố làm GIẢM giá (-):</span>
                    </div>
                    <div className="space-y-1 text-[11px]">
                      {explanation.top_negative_factors.map((f, i) => (
                        <div key={i} className="flex items-center justify-between gap-1">
                          <span className="text-slate-700 truncate">{f.feature_name}</span>
                          <span className="font-bold text-rose-700 bg-white px-1.5 py-0.5 rounded border border-rose-200 shrink-0 text-[10.5px]">
                            {f.impact_vnd_display} ({f.impact_pct}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Chi tiết tất cả các đặc trưng khi bấm mở rộng */}
              {showXai && explanation.all_factors?.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5 animate-in fade-in">
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">
                    Bảng xếp hạng đóng góp của 12 đặc trưng vào mức giá:
                  </div>
                  <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto pr-1">
                    {explanation.all_factors.map((f, i) => (
                      <div key={i} className="py-1.5 flex items-center justify-between text-[11px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-slate-400 font-mono w-4 shrink-0">#{f.importance_rank}</span>
                          <span className="font-medium text-slate-700 truncate">{f.feature_name}</span>
                          <span className="text-slate-400 truncate">({f.value_display})</span>
                        </div>
                        <span className={`font-bold shrink-0 ml-2 ${
                          f.direction === 'increase' ? 'text-emerald-600' :
                          f.direction === 'decrease' ? 'text-rose-600' : 'text-slate-400'
                        }`}>
                          {f.impact_vnd_display}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {result.model_info?.limitations?.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 flex items-start gap-1.5">
              <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-600" />
              <div>
                {result.model_info.limitations.map((lim, idx) => (
                  <p key={idx}>{lim}</p>
                ))}
              </div>
            </div>
          )}

          <div className="mt-3 pt-3 border-t border-emerald-200/60 text-[11px] text-emerald-900/80 leading-relaxed flex items-start gap-1.5">
            <Info size={14} className="shrink-0 mt-0.5 text-emerald-700" />
            <p>
              {result.disclaimer || 'Giá gợi ý được ước tính bởi mô hình Smart PropTech V6. Mức giá mang tính tham khảo hỗ trợ ra quyết định.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default AiPriceSuggestionWidget;
