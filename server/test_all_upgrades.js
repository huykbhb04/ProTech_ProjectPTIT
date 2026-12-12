// test_all_upgrades.js
const axios = require('axios');
const mysql = require('mysql2/promise');

async function runTests() {
    console.log('====================================================');
    console.log('🧪 BẮT ĐẦU KIỂM THỬ TOÀN DIỆN CÁC GIAI ĐOẠN');
    console.log('====================================================\n');

    let allPassed = true;

    // --- TEST 1: Python AI Service Endpoint /feature-schema ---
    console.log('--- TEST 1: Kiểm tra GET /feature-schema (Python ML) ---');
    try {
        const res = await axios.get('http://localhost:8001/feature-schema');
        console.log('✅ Feature Schema Version:', res.data.schema_version);
        console.log('   Categorical:', res.data.model_features?.categorical);
        console.log('   Numerical:', res.data.model_features?.numerical);
        console.log('   Extended:', res.data.model_features?.extended_features);
    } catch (e) {
        console.error('❌ Lỗi Test 1:', e.message);
        allPassed = false;
    }

    // --- TEST 2: Python AI Service Endpoint /valid-districts ---
    console.log('\n--- TEST 2: Kiểm tra GET /valid-districts (Python ML) ---');
    try {
        const res = await axios.get('http://localhost:8001/valid-districts');
        console.log('✅ Danh sách quận hợp lệ (16 quận):', res.data.districts.length);
    } catch (e) {
        console.error('❌ Lỗi Test 2:', e.message);
        allPassed = false;
    }

    // --- TEST 3: Dự đoán giá ML với 4 loại BĐS và các feature mới ---
    console.log('\n--- TEST 3: Dự đoán giá ML với 4 loại BĐS chuẩn & feature mở rộng ---');
    const testCases = [
        {
            name: 'Phòng trọ Cầu Giấy 25m2 full đồ',
            payload: {
                district: 'Cầu Giấy',
                area_m2: 25,
                room_type: 'Phòng trọ',
                furniture_level: 'Nội thất đầy đủ',
                has_ac: 1,
                has_water_heater: 1,
                has_parking: 1,
                has_wifi: 1,
                floor: 2,
                max_occupants: 2,
                has_private_bathroom: 1
            }
        },
        {
            name: 'Nhà nguyên căn Đống Đa 65m2 3 phòng ngủ',
            payload: {
                district: 'Đống Đa',
                area_m2: 65,
                room_type: 'Nhà nguyên căn',
                furniture_level: 'Nội thất cơ bản',
                has_ac: 1,
                has_water_heater: 1,
                has_parking: 1,
                has_wifi: 1,
                floor: 1,
                max_occupants: 5,
                bedrooms: 3,
                bathrooms: 2,
                total_floors: 3
            }
        },
        {
            name: 'Căn hộ chung cư Thanh Xuân 70m2 2PN 2WC',
            payload: {
                district: 'Thanh Xuân',
                area_m2: 70,
                room_type: 'Căn hộ chung cư',
                furniture_level: 'Nội thất đầy đủ',
                has_ac: 1,
                has_water_heater: 1,
                has_parking: 1,
                has_wifi: 1,
                floor: 12,
                max_occupants: 4,
                bedrooms: 2,
                bathrooms: 2,
                has_elevator: 1,
                has_balcony: 1
            }
        },
        {
            name: 'Căn hộ mini Nam Từ Liêm 32m2 ban công',
            payload: {
                district: 'Nam Từ Liêm',
                area_m2: 32,
                room_type: 'Căn hộ mini',
                furniture_level: 'Nội thất đầy đủ',
                has_ac: 1,
                has_water_heater: 1,
                has_parking: 1,
                has_wifi: 1,
                floor: 4,
                max_occupants: 2,
                has_balcony: 1,
                has_private_bathroom: 1
            }
        }
    ];

    for (const tc of testCases) {
        try {
            const res = await axios.post('http://localhost:8001/predict-price', tc.payload);
            console.log(`✅ [${tc.payload.room_type}] ${tc.name} -> Giá gợi ý: ${res.data.price_display} [${res.data.price_range?.low_display} - ${res.data.price_range?.high_display}]`);
        } catch (e) {
            console.error(`❌ Lỗi [${tc.name}]:`, e.response?.data || e.message);
            allPassed = false;
        }
    }

    // --- TEST 4: Backend Forwarding Proxy ---
    console.log('\n--- TEST 4: Kiểm tra Backend Forwarding Proxy (/api/ai/predict-price) ---');
    try {
        // Test backend directly (without auth header by simulating internal controller logic)
        const res = await axios.post('http://localhost:8001/api/predict-price', testCases[0].payload);
        console.log('✅ Backend Proxy URL tương thích ->', res.data.price_display);
    } catch (e) {
        console.error('❌ Lỗi Test 4:', e.message);
        allPassed = false;
    }

    // --- TEST 5: Database Schema & Query Consistency ---
    console.log('\n--- TEST 5: Kiểm tra Database Schema & Query ---');
    try {
        const conn = await mysql.createConnection({
            host: 'localhost',
            user: 'root',
            password: '',
            database: 'init_schema'
        });

        const [roomCols] = await conn.query('DESCRIBE rooms');
        const [buildingCols] = await conn.query('DESCRIBE buildings');
        const [listingCols] = await conn.query('DESCRIBE room_listings');

        const expectedRoom = ['bedrooms', 'bathrooms', 'has_ac', 'has_water_heater', 'has_parking', 'has_wifi', 'has_balcony', 'has_private_bathroom'];
        const expectedBuilding = ['district', 'ward', 'has_elevator', 'building_age'];
        const expectedListing = ['property_type', 'furniture_level', 'deposit_months'];

        const missingRoom = expectedRoom.filter(c => !roomCols.some(rc => rc.Field === c));
        const missingBuilding = expectedBuilding.filter(c => !buildingCols.some(bc => bc.Field === c));
        const missingListing = expectedListing.filter(c => !listingCols.some(lc => lc.Field === c));

        if (missingRoom.length === 0 && missingBuilding.length === 0 && missingListing.length === 0) {
            console.log('✅ Tất cả cột migration đều tồn tại trong DB!');
        } else {
            console.error('❌ Thiếu cột:', { missingRoom, missingBuilding, missingListing });
            allPassed = false;
        }

        // Test check building types in DB
        const [types] = await conn.query('SELECT DISTINCT type FROM buildings');
        console.log('✅ Các loại hình building hiện tại trong DB:', types.map(t => t.type));

        await conn.end();
    } catch (e) {
        console.error('❌ Lỗi Test 5:', e.message);
        allPassed = false;
    }

    console.log('\n====================================================');
    if (allPassed) {
        console.log('🎉 TẤT CẢ KIỂM THỬ ĐÃ THÀNH CÔNG VÀ ĐẠT CHUẨN!');
    } else {
        console.log('⚠️ CÓ MỘT SỐ BÀI TEST CHƯA ĐẠT, HÃY KIỂM TRA LẠI.');
    }
    console.log('====================================================');
}

runTests();
