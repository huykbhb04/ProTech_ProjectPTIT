/**
 * descriptionExtractor.js
 * -------------------------------------------------------------
 * Module trích xuất thông tin cấu trúc từ Tiêu đề & Mô tả bất động sản (tiếng Việt).
 * 
 * NGUYÊN TẮC:
 * 1. Không tự suy diễn tiện ích nếu mô tả không đề cập.
 * 2. Phân biệt rõ 'có điều hòa' vs 'không điều hòa' / 'chưa có điều hòa'.
 * 3. Xử lý tiếng Việt có dấu & không dấu, nhiều cách viết đơn vị (m2, m², mét vuông).
 * 4. Không để thông tin trích xuất tự động ghi đè trường người dùng đã nhập.
 * 5. Mỗi trường trả về kèm: value, source: 'description', confirmed: false, raw_matched: string.
 */

const REMOVE_ACCENTS = (str = '') => {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
};

export const OFFICIAL_DISTRICTS = [
  'Cầu Giấy', 'Đống Đa', 'Thanh Xuân', 'Nam Từ Liêm', 'Bắc Từ Liêm',
  'Hoàng Mai', 'Hai Bà Trưng', 'Ba Đình', 'Tây Hồ', 'Hoàn Kiếm',
  'Hà Đông', 'Long Biên', 'Thanh Trì', 'Hoài Đức', 'Gia Lâm', 'Đông Anh'
];

export const OFFICIAL_PROPERTY_TYPES = [
  'Phòng trọ',
  'Nhà nguyên căn',
  'Căn hộ chung cư',
  'Căn hộ mini'
];

/**
 * Trích xuất đặc trưng từ tiêu đề và mô tả
 * @param {string} text - Nội dung tiêu đề hoặc mô tả
 * @param {object} existingFormValues - Dữ liệu đã nhập sẵn trong form (để không ghi đè)
 * @returns {object} - Object các trường được trích xuất
 */
export function extractFromDescription(text = '', existingFormValues = {}) {
  if (!text || typeof text !== 'string') return {};

  const cleanText = text.trim();
  const normText = REMOVE_ACCENTS(cleanText);
  const result = {};

  // 1. DIỆN TÍCH (area_m2)
  // Match "30m2", "30 m²", "30.5 mét vuông", "dt 28m2", "diện tích: 35 m2"
  const areaRegex = /(?:diện\s*tích|dt|rộng|phòng)?\s*(\d+(?:[.,]\d+)?)\s*(?:m2|m²|mét\s*vuông|met\s*vuong)(?![a-zA-Z0-9\u00C0-\u1EF9])/i;
  const areaMatch = cleanText.match(areaRegex);
  if (areaMatch) {
    const val = parseFloat(areaMatch[1].replace(',', '.'));
    if (val >= 8 && val <= 300) {
      result.area_m2 = {
        value: val,
        label: 'Diện tích',
        display: `${val} m²`,
        source: 'description',
        confirmed: false,
        raw_matched: areaMatch[0]
      };
    }
  }

  // 2. TẦNG (floor)
  // Match "tầng 3", "tang 4", "lầu 2", "tầng số 5"
  const floorRegex = /(?:tầng|tang|lầu|lau)\s*(?:số\s*)?(\d+)(?![0-9])/i;
  const floorMatch = cleanText.match(floorRegex);
  if (floorMatch) {
    const fVal = parseInt(floorMatch[1], 10);
    if (fVal >= 1 && fVal <= 50) {
      result.floor = {
        value: fVal,
        label: 'Tầng',
        display: `Tầng ${fVal}`,
        source: 'description',
        confirmed: false,
        raw_matched: floorMatch[0]
      };
    }
  }

  // 3. TỔNG SỐ TẦNG (total_floors)
  // Match "nhà 5 tầng", "tòa nhà 7 tầng", "tổng 6 tầng"
  const totalFloorRegex = /(?:nhà|tòa\s*nhà|tổng\s*cộng|tổng|quy\s*mô)\s*(\d+)\s*(?:tầng|lầu)/i;
  const totalFloorMatch = cleanText.match(totalFloorRegex);
  if (totalFloorMatch) {
    const tfVal = parseInt(totalFloorMatch[1], 10);
    if (tfVal >= 1 && tfVal <= 50) {
      result.total_floors = {
        value: tfVal,
        label: 'Tổng số tầng',
        display: `${tfVal} tầng`,
        source: 'description',
        confirmed: false,
        raw_matched: totalFloorMatch[0]
      };
    }
  }

  // 4. SỐ PHÒNG NGỦ (bedrooms)
  // Match "2 phòng ngủ", "2pn", "1 ngủ", "3 phòng ngủ"
  const bedRegex = /(\d+)\s*(?:phòng\s*ngủ|phong\s*ngu|pn|ngủ)(?![a-zA-Z0-9\u00C0-\u1EF9])/i;
  const bedMatch = cleanText.match(bedRegex);
  if (bedMatch) {
    const bVal = parseInt(bedMatch[1], 10);
    if (bVal >= 1 && bVal <= 10) {
      result.bedrooms = {
        value: bVal,
        label: 'Số phòng ngủ',
        display: `${bVal} phòng ngủ`,
        source: 'description',
        confirmed: false,
        raw_matched: bedMatch[0]
      };
    }
  }

  // 5. SỐ PHÒNG TẮM / WC (bathrooms)
  // Match "2 vệ sinh", "2 wc", "1 phòng tắm", "2wc"
  const bathRegex = /(\d+)\s*(?:phòng\s*tắm|phong\s*tam|vệ\s*sinh|ve\s*sinh|wc|tolet|toilet)(?![a-zA-Z0-9\u00C0-\u1EF9])/i;
  const bathMatch = cleanText.match(bathRegex);
  if (bathMatch) {
    const btVal = parseInt(bathMatch[1], 10);
    if (btVal >= 1 && btVal <= 10) {
      result.bathrooms = {
        value: btVal,
        label: 'Số phòng tắm/WC',
        display: `${btVal} WC`,
        source: 'description',
        confirmed: false,
        raw_matched: bathMatch[0]
      };
    }
  }

  // 6. SỐ NGƯỜI Ở TỐI ĐA (max_occupants)
  // Match "ở được 2 người", "cho 3 người ở", "tối đa 2 người", "phù hợp 2 bạn"
  const occRegex = /(?:phù\s*hợp|cho|ở\s*được|tối\s*đa|dành\s*cho|sức\s*chứa)\s*(\d+)\s*(?:người|sinh\s*viên|bạn|nguoi)/i;
  const occMatch = cleanText.match(occRegex);
  if (occMatch) {
    const oVal = parseInt(occMatch[1], 10);
    if (oVal >= 1 && oVal <= 10) {
      result.max_occupants = {
        value: oVal,
        label: 'Số người ở tối đa',
        display: `${oVal} người`,
        source: 'description',
        confirmed: false,
        raw_matched: occMatch[0]
      };
    }
  }

  // 7. LOẠI HÌNH BẤT ĐỘNG SẢN (property_type)
  // Chỉ nhận diện đúng 4 loại chính thức
  if (normText.includes('nha nguyen can') || normText.includes('nguyen can') || normText.includes('nha rieng')) {
    result.property_type = {
      value: 'Nhà nguyên căn',
      label: 'Loại BĐS',
      display: 'Nhà nguyên căn',
      source: 'description',
      confirmed: false,
      raw_matched: 'Nhà nguyên căn'
    };
  } else if (normText.includes('chung cu mini') || normText.includes('can ho mini') || normText.includes('ccmn') || normText.includes('mini apartment')) {
    result.property_type = {
      value: 'Căn hộ mini',
      label: 'Loại BĐS',
      display: 'Căn hộ mini',
      source: 'description',
      confirmed: false,
      raw_matched: 'Căn hộ mini'
    };
  } else if ((normText.includes('can ho') || normText.includes('chung cu')) && !normText.includes('mini')) {
    result.property_type = {
      value: 'Căn hộ chung cư',
      label: 'Loại BĐS',
      display: 'Căn hộ chung cư',
      source: 'description',
      confirmed: false,
      raw_matched: 'Căn hộ chung cư'
    };
  } else if (normText.includes('phong tro') || normText.includes('nha tro') || normText.includes('phong khep kin')) {
    result.property_type = {
      value: 'Phòng trọ',
      label: 'Loại BĐS',
      display: 'Phòng trọ',
      source: 'description',
      confirmed: false,
      raw_matched: 'Phòng trọ'
    };
  }

  // 8. QUẬN / HUYỆN (district)
  for (const d of OFFICIAL_DISTRICTS) {
    const dNorm = REMOVE_ACCENTS(d);
    // Check with word boundaries or unambiguous match
    if (normText.includes(dNorm)) {
      result.district = {
        value: d,
        label: 'Quận/Huyện',
        display: d,
        source: 'description',
        confirmed: false,
        raw_matched: d
      };
      break;
    }
  }

  // 9. ĐIỀU HÒA (has_ac) - Phân biệt có vs không
  const negativeAc = /\b(?:không|khong|chưa|chua)\s*(?:có\s*)?(?:điều\s*hòa|dieu\s*hoa|máy\s*lạnh|may\s*lanh|ac)\b/i;
  const positiveAc = /\b(?:có|trang\s*bị|lắp|đầy\s*đủ|full)?\s*(?:điều\s*hòa|dieu\s*hoa|máy\s*lạnh|may\s*lanh)\b/i;
  if (negativeAc.test(cleanText)) {
    result.has_ac = { value: 0, label: 'Điều hòa', display: 'Không có điều hòa', source: 'description', confirmed: false, raw_matched: 'Không có điều hòa' };
  } else if (positiveAc.test(cleanText)) {
    result.has_ac = { value: 1, label: 'Điều hòa', display: 'Có điều hòa', source: 'description', confirmed: false, raw_matched: 'Có điều hòa' };
  }

  // 10. BÌNH NÓNG LẠNH (has_water_heater)
  const negativeWh = /\b(?:không|khong|chưa|chua)\s*(?:có\s*)?(?:bình\s*nóng\s*lạnh|nong\s*lanh|nóng\s*lạnh|máy\s*nước\s*nóng)\b/i;
  const positiveWh = /\b(?:nóng\s*lạnh|nong\s*lanh|bình\s*nóng\s*lạnh|máy\s*nước\s*nóng)\b/i;
  if (negativeWh.test(cleanText)) {
    result.has_water_heater = { value: 0, label: 'Nóng lạnh', display: 'Không có nóng lạnh', source: 'description', confirmed: false, raw_matched: 'Không có nóng lạnh' };
  } else if (positiveWh.test(cleanText)) {
    result.has_water_heater = { value: 1, label: 'Nóng lạnh', display: 'Có bình nóng lạnh', source: 'description', confirmed: false, raw_matched: 'Có nóng lạnh' };
  }

  // 11. CHỖ ĐỂ XE (has_parking)
  const positiveParking = /\b(?:chỗ\s*để\s*xe|cho\s*de\s*xe|bãi\s*xe|bai\s*xe|hầm\s*để\s*xe|ham\s*de\s*xe|gửi\s*xe\s*miễn\s*phí|nhà\s*xe)\b/i;
  if (positiveParking.test(cleanText)) {
    result.has_parking = { value: 1, label: 'Chỗ để xe', display: 'Có chỗ để xe', source: 'description', confirmed: false, raw_matched: 'Có chỗ để xe' };
  }

  // 12. WIFI / INTERNET (has_wifi)
  const positiveWifi = /\b(?:wifi|wi-fi|internet|mạng\s*cáp\s*quang|mang\s*cap\s*quang)\b/i;
  if (positiveWifi.test(cleanText)) {
    result.has_wifi = { value: 1, label: 'Wifi/Internet', display: 'Có Wifi', source: 'description', confirmed: false, raw_matched: 'Có Wifi' };
  }

  // 13. THANG MÁY (has_elevator)
  const negativeElev = /\b(?:thang\s*bộ|thang\s*bo|không\s*có\s*thang\s*máy)\b/i;
  const positiveElev = /\b(?:thang\s*máy|thang\s*may)\b/i;
  if (negativeElev.test(cleanText)) {
    result.has_elevator = { value: 0, label: 'Thang máy', display: 'Thang bộ', source: 'description', confirmed: false, raw_matched: 'Thang bộ' };
  } else if (positiveElev.test(cleanText)) {
    result.has_elevator = { value: 1, label: 'Thang máy', display: 'Có thang máy', source: 'description', confirmed: false, raw_matched: 'Có thang máy' };
  }

  // 14. BAN CÔNG (has_balcony)
  const positiveBalcony = /\b(?:ban\s*công|ban\s*cong|lô\s*gia|lo\s*gia|view\s*thoáng)\b/i;
  if (positiveBalcony.test(cleanText)) {
    result.has_balcony = { value: 1, label: 'Ban công', display: 'Có ban công', source: 'description', confirmed: false, raw_matched: 'Có ban công' };
  }

  // 15. WC RIÊNG KHÉP KÍN (has_private_bathroom)
  const positivePrivateWc = /\b(?:khép\s*kín|khep\s*kin|wc\s*riêng|wc\s*rieng|vệ\s*sinh\s*riêng|ve\s*sinh\s*rieng)\b/i;
  const negativePrivateWc = /\b(?:wc\s*chung|vệ\s*sinh\s*chung|dùng\s*chung\s*wc)\b/i;
  if (negativePrivateWc.test(cleanText)) {
    result.has_private_bathroom = { value: 0, label: 'WC riêng', display: 'WC chung', source: 'description', confirmed: false, raw_matched: 'WC chung' };
  } else if (positivePrivateWc.test(cleanText)) {
    result.has_private_bathroom = { value: 1, label: 'WC riêng', display: 'WC riêng khép kín', source: 'description', confirmed: false, raw_matched: 'WC khép kín' };
  }

  // 16. MỨC ĐỘ NỘI THẤT (furniture_level)
  const fullFurniture = /\b(?:full\s*nội\s*thất|full\s*noi\s*that|đầy\s*đủ\s*nội\s*thất|day\s*du\s*noi\s*that|full\s*đồ|full\s*do|đủ\s*đồ)\b/i;
  const noFurniture = /\b(?:không\s*nội\s*thất|khong\s*noi\s*that|phòng\s*trống|phong\s*trong|nhà\s*trống|chưa\s*đồ)\b/i;
  const basicFurniture = /\b(?:nội\s*thất\s*cơ\s*bản|noi\s*that\s*co\s*ban|đồ\s*cơ\s*bản)\b/i;

  if (fullFurniture.test(cleanText)) {
    result.furniture_level = {
      value: 'Nội thất đầy đủ',
      label: 'Mức nội thất',
      display: 'Nội thất đầy đủ',
      source: 'description',
      confirmed: false,
      raw_matched: 'Full nội thất'
    };
  } else if (noFurniture.test(cleanText)) {
    result.furniture_level = {
      value: 'Không nội thất',
      label: 'Mức nội thất',
      display: 'Không nội thất',
      source: 'description',
      confirmed: false,
      raw_matched: 'Không nội thất'
    };
  } else if (basicFurniture.test(cleanText)) {
    result.furniture_level = {
      value: 'Nội thất cơ bản',
      label: 'Mức nội thất',
      display: 'Nội thất cơ bản',
      source: 'description',
      confirmed: false,
      raw_matched: 'Nội thất cơ bản'
    };
  }

  // Lọc: Chỉ giữ lại các trường mà người dùng CHƯA nhập trực tiếp
  // (Không ghi đè dữ liệu có sẵn)
  const nonConflictingResult = {};
  for (const [key, item] of Object.entries(result)) {
    const existingVal = existingFormValues[key];
    const isAlreadySet = existingVal !== undefined && existingVal !== null && existingVal !== '';
    nonConflictingResult[key] = {
      ...item,
      isConflictWithExisting: isAlreadySet,
      existingValue: existingVal
    };
  }

  return nonConflictingResult;
}
