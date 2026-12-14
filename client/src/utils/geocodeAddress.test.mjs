import test from 'node:test';
import assert from 'node:assert/strict';
import { geocodeAddress, splitAddress } from './geocodeAddress.js';

const feature = (lat, lng, properties) => ({ geometry: { coordinates: [lng, lat] }, properties });
const district = feature(20.9541, 105.7601, { osm_key: 'boundary', name: 'Quận Hà Đông' });
const otherDistrict = feature(21.0145, 105.8234, { osm_key: 'boundary', name: 'Quận Đống Đa' });
const ward = feature(20.9816, 105.7835, { osm_key: 'boundary', name: 'Phường Mỗ Lao' });
const road = feature(20.9791, 105.7863, { osm_key: 'highway', name: 'Đường Trần Phú' });
const farRoad = feature(21.0313, 105.8366, { osm_key: 'highway', name: 'Phố Trần Phú' });
const house = feature(20.9834, 105.7911, { osm_key: 'building', name: 'Tòa nhà Machinco1', housenumber: '10', street: 'Đường Trần Phú' });

const address = { street: '10 Trần Phú', ward: 'Phường Mộ Lao', district: 'Quận Hà Đông', province: 'Thành phố Hà Nội' };

// `answers` maps a piece of the query to the features it returns.
const service = (answers, asked = []) => async (url) => {
    const q = new URL(url).searchParams.get('q');
    asked.push(q);
    const key = Object.keys(answers).find(name => q.includes(name));
    if (key && answers[key] instanceof Error) throw answers[key];
    return { ok: true, json: async () => ({ features: key ? answers[key] : [] }) };
};

const find = (answers, parts = address, asked) => geocodeAddress(parts, { fetchImpl: service(answers, asked) });

test('pins the house number when the map knows it', async () => {
    const found = await find({ '10 Trần Phú': [house], 'Mộ Lao': [ward], 'Hà Đông': [district] });
    assert.deepEqual(found, { lat: 20.9834, lng: 105.7911, level: 'house' });
});

test('falls back to the street, skipping one of the same name across town', async () => {
    const found = await find({ '10 Trần Phú': [], 'Trần Phú': [farRoad, road], 'Mộ Lao': [ward], 'Hà Đông': [district] });
    assert.deepEqual(found, { lat: 20.9791, lng: 105.7863, level: 'street' });
});

test('falls back to the ward, then to the district', async () => {
    assert.equal((await find({ 'Mộ Lao': [ward], 'Hà Đông': [district] })).level, 'ward');
    assert.deepEqual(await find({ 'Hà Đông': [district] }), { lat: 20.9541, lng: 105.7601, level: 'district' });
});

test('takes the district that was asked for, not the first answer', async () => {
    assert.equal((await find({ 'Hà Đông': [otherDistrict, district] })).lat, 20.9541);
});

test('does not mistake ward 10 for ward 1', async () => {
    const ten = feature(10.77, 106.69, { osm_key: 'boundary', name: 'Phường 10' });
    const one = feature(10.79, 106.70, { osm_key: 'boundary', name: 'Phường 1' });
    const quarter = feature(10.78, 106.70, { osm_key: 'boundary', name: 'Quận 3' });
    const found = await find({ 'Phường 1': [ten, one], 'Quận 3': [quarter] },
        { ward: 'Phường 1', district: 'Quận 3', province: 'Thành phố Hồ Chí Minh' });
    assert.equal(found.lat, 10.79);
});

test('finds the main street when the alley is not on the map', async () => {
    const found = await find({ 'ngõ 5 Trần Phú': [], 'Trần Phú': [road], 'Hà Đông': [district] },
        { ...address, ward: '', street: 'Số 12 ngõ 5 Trần Phú' });
    assert.equal(found.level, 'street');
});

test('keeps what it has when a later search fails', async () => {
    assert.equal((await find({ 'Mộ Lao': new Error('down'), 'Trần Phú': new Error('down'), 'Hà Đông': [district] })).level, 'district');
});

test('reports a map service that does not answer at all', async () => {
    await assert.rejects(find({ 'Hà Đông': new Error('down') }));
});

test('uses the province alone, and gives nothing for an unknown place', async () => {
    const province = feature(21.85, 106.76, { osm_key: 'place', name: 'Lạng Sơn' });
    assert.equal((await find({ 'Lạng Sơn': [province] }, { province: 'Tỉnh Lạng Sơn' })).level, 'province');
    assert.equal(await find({}, address), null);
    assert.equal(await find({}, {}), null);
});

test('asks nothing about the street until one is typed', async () => {
    const asked = [];
    await find({ 'Hà Đông': [district], 'Mộ Lao': [ward] }, { ...address, street: '  ' }, asked);
    assert.equal(asked.length, 2);
});

test('finds a numbered district, which only shows up as a boundary', async () => {
    const townHall = feature(10.7766, 106.7009, { osm_key: 'amenity', name: 'Trụ sở Ủy ban nhân dân' });
    const one = feature(10.7754, 106.6996, { osm_key: 'boundary', name: 'Quận 1', city: 'Thành phố Hồ Chí Minh' });
    const fetchImpl = async url => ({ ok: true, json: async () => ({ features: new URL(url).searchParams.get('osm_tag') === 'boundary' ? [one] : [townHall] }) });
    const found = await geocodeAddress({ district: 'Quận 1', province: 'Thành phố Hồ Chí Minh' }, { fetchImpl });
    assert.equal(found.lat, 10.7754);
});

test('picks the district of the right province among same-named ones', async () => {
    const inTienGiang = feature(10.45, 106.34, { name: 'Huyện Châu Thành', state: 'Tiền Giang' });
    const inBenTre = feature(10.29, 106.36, { name: 'Huyện Châu Thành', state: 'Bến Tre' });
    const parts = { district: 'Huyện Châu Thành', province: 'Tỉnh Bến Tre' };
    assert.equal((await find({ 'Châu Thành': [inTienGiang, inBenTre] }, parts)).lat, 10.29);
    assert.equal(await find({ 'Châu Thành': [inTienGiang, inTienGiang] }, parts), null);
});

test('does not ask the same thing twice while the street is being typed', async () => {
    const asked = [];
    const fetchImpl = service({ '10 Trần Phú': [], 'Trần Phú': [road], 'Mộ Lao': [ward], 'Hà Đông': [district] }, asked);
    await geocodeAddress({ ...address, street: '' }, { fetchImpl });
    await geocodeAddress(address, { fetchImpl });
    assert.equal(asked.filter(q => q.includes('Hà Đông')).length, 1);
    assert.equal(asked.filter(q => q === 'Phường Mộ Lao').length, 1);
});

test('reads back every shape of saved address', () => {
    const parts = (street, ward, district, province) => ({ street, ward, district, province });
    const cases = {
        'xuân đỉnh, Thành phố Hà Nội, Quận Tây Hồ, Phường Nhật Tân': parts('xuân đỉnh', 'Phường Nhật Tân', 'Quận Tây Hồ', 'Thành phố Hà Nội'),
        'Số nhà 7, Phường Quảng An, Quận Tây Hồ, Thành phố Hà Nội': parts('Số nhà 7', 'Phường Quảng An', 'Quận Tây Hồ', 'Thành phố Hà Nội'),
        '12 Lê Lợi, Quận 1, TP.HCM': parts('12 Lê Lợi', '', 'Quận 1', 'Thành phố Hồ Chí Minh'),
        '78 Đinh Tiên Hoàng, Bình Thạnh, TP.HCM': parts('78 Đinh Tiên Hoàng', '', 'Bình Thạnh', 'Thành phố Hồ Chí Minh'),
        'Ngõ 20 Hồ Tùng Mậu, Cầu Giấy, Hà Nội': parts('Ngõ 20 Hồ Tùng Mậu', '', 'Cầu Giấy', 'Hà Nội'),
        '5 Võ Văn Ngân, Thành phố Hồ Chí Minh, Thành phố Thủ Đức': parts('5 Võ Văn Ngân', '', 'Thành phố Thủ Đức', 'Thành phố Hồ Chí Minh'),
        '10 Trần Phú': parts('10 Trần Phú', '', '', ''),
        '': parts('', '', '', ''),
    };
    for (const [address, expected] of Object.entries(cases)) assert.deepEqual(splitAddress(address), expected, address);
});
