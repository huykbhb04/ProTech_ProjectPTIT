import test from 'node:test';
import assert from 'node:assert/strict';

import { createApi } from '../src/lib/api.js';
import { assetUrl, filterListings, formatPrice, isRenterRole, searchListings } from '../src/lib/listings.js';

const reply = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

test('api sends the JSON body and the signed-in token', async () => {
    let seen;
    const api = createApi({
        baseUrl: 'https://example.test/api',
        getToken: () => 'abc',
        fetchImpl: async (url, options) => { seen = { url, ...options }; return reply(200, { ok: 1 }); },
    });

    const data = await api.request('/auth/login', { method: 'POST', body: { email: 'a@b.c' } });

    assert.deepEqual(data, { ok: 1 });
    assert.equal(seen.url, 'https://example.test/api/auth/login');
    assert.equal(seen.method, 'POST');
    assert.equal(seen.headers.Authorization, 'Bearer abc');
    assert.equal(seen.body, '{"email":"a@b.c"}');
});

test('api reports the message the server sent', async () => {
    const api = createApi({
        baseUrl: 'x',
        fetchImpl: async () => reply(401, { message: 'Sai email hoặc mật khẩu' }),
    });

    await assert.rejects(api.request('/auth/login'), { message: 'Sai email hoặc mật khẩu', status: 401 });
});

test('api explains a network failure and a non-JSON error page', async () => {
    const offline = createApi({ baseUrl: 'x', fetchImpl: async () => { throw new TypeError('Network request failed'); } });
    await assert.rejects(offline.request('/a'), { message: /Không kết nối được máy chủ/, status: 0 });

    const broken = createApi({ baseUrl: 'x', fetchImpl: async () => reply(502, '<html>Bad gateway</html>') });
    await assert.rejects(broken.request('/a'), { message: /502/, status: 502 });
});

test('api signs out only when a token it sent is rejected', async () => {
    let signedOut = 0;
    let token = null;
    const api = createApi({
        baseUrl: 'x',
        getToken: () => token,
        onUnauthorized: () => { signedOut += 1; },
        fetchImpl: async () => reply(401, { message: 'no' }),
    });

    await assert.rejects(api.request('/auth/login'));
    assert.equal(signedOut, 0);

    token = 'expired';
    await assert.rejects(api.request('/bookings'));
    assert.equal(signedOut, 1);
});

test('prices read like the website', () => {
    assert.equal(formatPrice('3000000.00'), '3tr');
    assert.equal(formatPrice(3850000), '3.9tr');
    assert.equal(formatPrice(500000), '500.000đ');
    assert.equal(formatPrice(null), 'Liên hệ');
});

test('search ignores accents and looks at title, building and address', () => {
    const rooms = [
        { listing_id: 1, title: 'Phòng trọ gần PTIT', building_name: 'Nhà A', address: 'Quận Hà Đông' },
        { listing_id: 2, title: 'Căn hộ mini', building_name: 'Nhà Đỏ', address: 'Quận Ba Đình' },
    ];
    const ids = query => searchListings(rooms, query).map(room => room.listing_id);

    assert.deepEqual(ids('ha dong'), [1]);
    assert.deepEqual(ids('NHA DO'), [2]);
    assert.deepEqual(ids('phong tro'), [1]);
    assert.deepEqual(ids('  '), [1, 2]);
});

test('only renters use the app', () => {
    assert.equal(isRenterRole('tenant'), true);
    assert.equal(isRenterRole('guest'), true);
    assert.equal(isRenterRole('landlord'), false);
    assert.equal(isRenterRole('admin'), false);
});

test('image paths on the backend get the backend address', () => {
    const api = 'https://example.test/api';
    assert.equal(assetUrl('https://res.cloudinary.com/x.jpg', api), 'https://res.cloudinary.com/x.jpg');
    assert.equal(assetUrl('/uploads/x.jpg', api), 'https://example.test/uploads/x.jpg');
    assert.equal(assetUrl(undefined, api), null);
});

test('price and area filters narrow the list', () => {
    const rooms = [
        { listing_id: 1, rent_price: '1800000.00', area: 15 },
        { listing_id: 2, rent_price: '3000000.00', area: 25 },
        { listing_id: 3, rent_price: '6000000.00', area: 45 },
    ];
    const ids = filters => filterListings(rooms, filters).map(room => room.listing_id);

    assert.deepEqual(ids({}), [1, 2, 3]);
    assert.deepEqual(ids({ maxPrice: 3000000 }), [1, 2]);
    assert.deepEqual(ids({ area: 'medium' }), [2]);
    assert.deepEqual(ids({ area: 'large', maxPrice: 3000000 }), []);
});
