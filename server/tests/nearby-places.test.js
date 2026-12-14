const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { toPlaces, createNearbyFinder } = require('../src/utils/nearbyPlaces');

const origin = { lat: 21, lng: 105.8 };
// One thousandth of a degree of latitude is about 111 m.
const point = (id, latOffset, tag, name) => ({ id, lat: origin.lat + latOffset, lng: origin.lng, tag, name });

test('sorts places into the six categories, nearest first', () => {
    const places = toPlaces([
        point(1, 0.004, 'amenity:school', 'Trường xa'),
        point(2, 0.001, 'amenity:kindergarten', 'Mầm non gần'),
        point(3, 0.002, 'amenity:hospital', 'Bệnh viện'),
        point(4, 0.002, 'amenity:marketplace', 'Chợ'),
        point(5, 0.002, 'shop:supermarket', 'Siêu thị'),
        point(6, 0.002, 'shop:convenience', 'Tiện lợi'),
        point(7, 0.002, 'amenity:pharmacy', 'Nhà thuốc'),
        point(8, 0.002, 'amenity:bank', 'Ngân hàng'),
    ], origin);
    assert.equal(places[0].name, 'Mầm non gần');
    assert.equal(places.at(-1).name, 'Trường xa');
    assert.deepEqual(Object.fromEntries(places.map(p => [p.name, p.category])), {
        'Trường xa': 'school', 'Mầm non gần': 'school', 'Bệnh viện': 'hospital', 'Chợ': 'market',
        'Siêu thị': 'market', 'Tiện lợi': 'convenience', 'Nhà thuốc': 'pharmacy', 'Ngân hàng': 'bank',
    });
});

test('measures distance and walking time', () => {
    const [place] = toPlaces([point(1, 0.004, 'amenity:bank', 'A')], origin);
    assert.ok(Math.abs(place.distance - 445) <= 2, `distance ${place.distance}`);
    assert.equal(place.walkMinutes, 6);
});

test('drops places that are unnamed, unrelated or farther than 2 km', () => {
    assert.deepEqual(toPlaces([
        point(1, 0.001, 'amenity:bank'),
        point(2, 0.001, 'amenity:cafe', 'Quán'),
        point(3, 0.02, 'amenity:bank', 'Quá xa'),
    ], origin), []);
});

test('lists a place mapped twice once', () => {
    const places = toPlaces([
        point('W9', 0.001, 'amenity:school', 'THCS A'),
        point('N1', 0.0012, 'amenity:school', 'THCS A'),
        point('N2', 0.009, 'amenity:school', 'THCS A'),
    ], origin);
    assert.deepEqual(places.map(p => p.id), ['W9', 'N2']);
});

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'nearby-'));
const json = body => ({ ok: true, json: async () => body });
const busy = { ok: false, status: 504 };
const overpassReply = json({ elements: [
    { type: 'node', id: 1, lat: origin.lat + 0.001, lon: origin.lng, tags: { amenity: 'bank', name: 'NH' } },
    { type: 'way', id: 2, center: { lat: origin.lat + 0.002, lon: origin.lng }, tags: { shop: 'supermarket', name: 'ST' } },
] });

test('gets every category within 2 km in one request', async () => {
    const calls = [];
    const find = createNearbyFinder({ cacheDir: await tmp(), fetchImpl: async (url, options) => {
        calls.push({ url, query: new URLSearchParams(options.body).get('data') });
        return overpassReply;
    } });
    const [first, second] = await Promise.all([find(origin), find(origin)]);
    assert.deepEqual(first.places.map(p => [p.id, p.category]), [['N1', 'bank'], ['W2', 'market']]);
    assert.deepEqual(first.more, []);
    assert.deepEqual(second, first);
    assert.equal(calls.length, 1);
    assert.match(calls[0].query, /around:2000,21,105\.8/);
    for (const tag of ['school', 'kindergarten', 'hospital', 'marketplace', 'pharmacy', 'bank', 'supermarket', 'convenience']) {
        assert.ok(calls[0].query.includes(tag), tag);
    }
});

test('keeps the answer through a server restart', async () => {
    const cacheDir = await tmp();
    await createNearbyFinder({ cacheDir, fetchImpl: async () => overpassReply })(origin);
    const afterRestart = createNearbyFinder({ cacheDir, fetchImpl: async () => { throw new Error('must not ask again'); } });
    assert.equal((await afterRestart(origin)).places.length, 2);
});

test('asks the second map service one category at a time when the first is busy', async () => {
    let active = 0;
    let mostAtOnce = 0;
    const urls = [];
    const many = Array.from({ length: 50 }, (_, i) => ({
        geometry: { coordinates: [origin.lng, origin.lat + 0.0001 * (i + 1)] },
        properties: { osm_type: 'N', osm_id: i, osm_key: 'amenity', osm_value: 'bank', name: `NH ${i}` },
    }));
    const find = createNearbyFinder({ cacheDir: await tmp(), fetchImpl: async (url) => {
        if (url.includes('overpass')) return busy;
        urls.push(new URL(url));
        mostAtOnce = Math.max(mostAtOnce, ++active);
        await new Promise(resolve => setImmediate(resolve));
        active -= 1;
        return json({ features: url.includes('amenity%3Abank') ? many : [] });
    } });
    const result = await find(origin);
    assert.equal(result.places.length, 50);
    assert.deepEqual(result.more, ['bank']);
    assert.equal(urls.length, 6);
    assert.equal(mostAtOnce, 1);
    assert.ok(urls.every(url => url.searchParams.get('radius') === '2'));
});

test('refreshes after 30 days and falls back to the old answer if that fails', async () => {
    const cacheDir = await tmp();
    let time = 0;
    let calls = 0;
    let down = false;
    const find = createNearbyFinder({ cacheDir, now: () => time, fetchImpl: async () => { calls += 1; return down ? busy : overpassReply; } });
    await find(origin);
    time = 31 * 24 * 60 * 60 * 1000;
    down = true;
    assert.equal((await find(origin)).places.length, 2);
    assert.ok(calls > 1);
});

test('does not keep a failed search', async () => {
    const cacheDir = await tmp();
    let down = true;
    const find = createNearbyFinder({ cacheDir, fetchImpl: async () => (down ? busy : overpassReply) });
    await assert.rejects(find(origin));
    down = false;
    assert.equal((await find(origin)).places.length, 2);
});
