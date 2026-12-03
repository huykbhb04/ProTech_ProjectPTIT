// test_extractor.mjs
import { extractFromDescription } from './descriptionExtractor.js';

const samples = [
  {
    title: 'Cho thuê căn hộ mini 30m2 tại Cầu Giấy, tầng 3, full nội thất, có điều hòa, nóng lạnh, ban công, WC riêng, phù hợp 2 người ở.',
    expected: {
      area_m2: 30,
      floor: 3,
      district: 'Cầu Giấy',
      property_type: 'Căn hộ mini',
      furniture_level: 'Nội thất đầy đủ',
      has_ac: 1,
      has_water_heater: 1,
      has_balcony: 1,
      has_private_bathroom: 1,
      max_occupants: 2
    }
  },
  {
    title: 'Phòng trọ giá rẻ Đống Đa 18 m², không có điều hòa, có nóng lạnh, wc chung, ở tối đa 1 người',
    expected: {
      area_m2: 18,
      district: 'Đống Đa',
      property_type: 'Phòng trọ',
      has_ac: 0,
      has_water_heater: 1,
      has_private_bathroom: 0,
      max_occupants: 1
    }
  },
  {
    title: 'Nhà nguyên căn 65 mét vuông Thanh Xuân, nhà 4 tầng, 3 phòng ngủ, 2 vệ sinh, có chỗ để xe ô tô, nội thất cơ bản',
    expected: {
      area_m2: 65,
      district: 'Thanh Xuân',
      property_type: 'Nhà nguyên căn',
      total_floors: 4,
      bedrooms: 3,
      bathrooms: 2,
      has_parking: 1,
      furniture_level: 'Nội thất cơ bản'
    }
  }
];

console.log('🧪 KIỂM THỬ MODULE TRÍCH XUẤT TIẾNG VIỆT (descriptionExtractor.js)\n');

let allOk = true;
samples.forEach((s, idx) => {
  console.log(`--- Test ${idx + 1}: "${s.title}" ---`);
  const extracted = extractFromDescription(s.title);
  
  for (const [key, expVal] of Object.entries(s.expected)) {
    const actVal = extracted[key]?.value;
    if (actVal === expVal) {
      console.log(`  ✅ [${key}]: ${actVal} (khớp kỳ vọng)`);
    } else {
      console.error(`  ❌ [${key}]: Nhận được ${actVal}, kỳ vọng ${expVal}`);
      allOk = false;
    }
  }
  console.log('');
});

// Test không ghi đè giá trị có sẵn
console.log('--- Test Không ghi đè giá trị đã nhập trực tiếp ---');
const existingForm = { area_m2: 45, floor: 5 };
const resWithExisting = extractFromDescription('Phòng 30m2 tầng 2 Cầu Giấy', existingForm);
if (resWithExisting.area_m2.isConflictWithExisting && resWithExisting.area_m2.existingValue === 45) {
  console.log('  ✅ Phát hiện xung đột chính xác: Không tự động ghi đè area_m2=45 bằng 30m2');
} else {
  console.error('  ❌ Không nhận diện được xung đột dữ liệu');
  allOk = false;
}

if (allOk) {
  console.log('\n🎉 TẤT CẢ TEST TRÍCH XUẤT TIẾNG VIỆT ĐỀU ĐẠT CHUẨN!');
} else {
  console.log('\n⚠️ CÓ LỖI TRÍCH XUẤT.');
}
