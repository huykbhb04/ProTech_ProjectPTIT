import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geocodeWard, listingsAround, byCloseness } from './wardArea.js';

const feature = (lat, lng, name, extra = {}) => ({ geometry: { coordinates: [lng, lat] }, properties: { name, city: 'Hà Nội', ...extra } });
const service = answers => async url => {
    const params = new URL(url).searchParams;
    const found = answers[`${params.get('q')}${params.get('osm_tag') ? ' [boundary]' : ''}`] ?? [];
    return { ok: true, json: async () => ({ features: found }) };
};
const hanoi = ward => ({ ward, province: 'Thành phố Hà Nội' });

test('takes the ward boundary over other places carrying its name', async () => {
    const fetchImpl = service({ 'Phường Tây Mỗ Hà Nội': [
        feature(21.0061, 105.7439, 'Công an phường Tây Mỗ (Trụ sở chính)', { osm_value: 'police' }),
        feature(21.0003, 105.7482, 'Phường Tây Mỗ', { osm_value: 'administrative' }),
    ] });
    assert.deepEqual(await geocodeWard(hanoi('Phường Tây Mỗ'), { fetchImpl }), { lat: 21.0003, lng: 105.7482 });
});

test('falls back to the ward office, never to a ward with a longer name', async () => {
    const fetchImpl = service({ 'Phường Tân Sơn Hà Nội': [
        feature(10.1, 105.1, 'Ủy ban nhân dân phường Tân Sơn Nhất'),
        feature(21.0287, 105.7866, 'Đảng uỷ - UBND phường Tân Sơn'),
    ] });
    assert.deepEqual(await geocodeWard(hanoi('Phường Tân Sơn'), { fetchImpl }), { lat: 21.0287, lng: 105.7866 });
});

test('ignores the same ward name in another province', async () => {
    const fetchImpl = service({ 'Phường Tân Sơn Hà Nội': [
        feature(10.8, 106.6, 'Phường Tân Sơn', { city: 'Thủ Đức', state: 'Thành phố Hồ Chí Minh' }),
        feature(13.0, 108.0, 'Phường Tân Sơn', { city: 'Pleiku', state: 'Gia Lai' }),
    ] });
    assert.equal(await geocodeWard(hanoi('Phường Tân Sơn'), { fetchImpl }), null);
});

test('uses the older area of the same name when the new ward is not mapped', async () => {
    const fetchImpl = service({ 'Hà Đông Hà Nội [boundary]': [feature(20.9541, 105.7601, 'Quận Hà Đông', { city: 'Hanoi' })] });
    assert.deepEqual(await geocodeWard(hanoi('Phường Hà Đông'), { fetchImpl }), { lat: 20.9541, lng: 105.7601 });
});

test('says so when the service is down', async () => {
    const fetchImpl = async () => { throw new TypeError('offline'); };
    await assert.rejects(geocodeWard(hanoi('Phường Tây Mỗ'), { fetchImpl }));
});

const listing = (id, address, lat, lng) => ({ id, address, coordinates: lat ? JSON.stringify({ lat, lng }) : null });
const listings = [
    listing('cầu giấy', '1 Trung Kính, Cầu Giấy, Hà Nội', 21.0286, 105.8000),
    listing('hà đông', '10 Trần Phú, Hà Đông, Hà Nội', 20.9834, 105.7911),
    listing('sài gòn', '12 Lê Lợi, Quận 1, TP.HCM', 10.7756, 106.7019),
    listing('chưa ghim', '5 Mễ Trì, Nam Từ Liêm, Hà Nội'),
    listing('trong phường', '2 Hữu Hưng, Phường Tây Mỗ, Hà Nội'),
    listing('chưa ghim tỉnh khác', '3 Lê Lợi, Quận 1, TP.HCM'),
];
const ids = found => [...found].sort(byCloseness).map(item => item.id);

test('keeps what is around the ward, nearest first', () => {
    const found = listingsAround(listings, { ...hanoi('Phường Tây Mỗ'), center: { lat: 21.0003, lng: 105.7482 } });
    assert.deepEqual(ids(found), ['trong phường', 'hà đông', 'cầu giấy', 'chưa ghim']);
    assert.equal(found.find(item => item.id === 'trong phường').inWard, true);
    assert.equal(Math.round(found.find(item => item.id === 'hà đông').distance / 100), 48);
    assert.equal(found.find(item => item.id === 'chưa ghim').distance, null);
});

test('without a ward position it keeps the province, by address', () => {
    const found = listingsAround(listings, { ...hanoi('Phường Tây Mỗ'), center: null });
    assert.deepEqual(ids(found).sort(), ['cầu giấy', 'chưa ghim', 'hà đông', 'trong phường'].sort());
    assert.equal(ids(found)[0], 'trong phường');
});

// A browser set to English otherwise gets translated names, which match nothing.
test('asks for names as they are written locally', async () => {
    const asked = [];
    const fetchImpl = async url => {
        asked.push(new URL(url).searchParams.get('lang'));
        return { ok: true, json: async () => ({ features: [] }) };
    };
    await geocodeWard(hanoi('Phường Tây Mỗ'), { fetchImpl });
    assert.ok(asked.length && asked.every(lang => lang === 'default'), asked.join());
});
