'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const sourceRoot = path.resolve(__dirname, '../src');

// No application require is allowed to escape the VM and open a real connection.
function loadModule(relativePath, dependencies, env = {}) {
    const filename = path.join(sourceRoot, relativePath);
    const module = { exports: {} };
    const context = vm.createContext({
        module,
        exports: module.exports,
        require(name) {
            // The price rules are plain functions, so the real module is used.
            if (name === '../utils/contractPrices') return require('../src/utils/contractPrices');
            assert.ok(Object.hasOwn(dependencies, name), `Unmocked dependency ${name} in ${relativePath}`);
            return dependencies[name];
        },
        process: { env: { ...env } },
        Buffer,
        URLSearchParams,
        console: { error() {}, log() {}, warn() {} },
    });
    const wrapper = new vm.Script(
        `(function (exports, require, module, __filename, __dirname) {\n${fs.readFileSync(filename, 'utf8')}\n})`,
        { filename }
    ).runInContext(context);
    wrapper(module.exports, context.require, module, filename, path.dirname(filename));
    return module.exports;
}

function spy(implementation = async () => undefined) {
    const calls = [];
    const fn = (...args) => {
        calls.push(args);
        return implementation(...args);
    };
    fn.calls = calls;
    return fn;
}

function modelMock(overrides = {}) {
    const calls = [];
    const methods = new Map();
    return {
        calls,
        value: new Proxy({}, {
            get(_target, name) {
                if (!methods.has(name)) {
                    methods.set(name, (...args) => {
                        calls.push({ method: name, args });
                        return Object.hasOwn(overrides, name) ? overrides[name](...args) : Promise.resolve(null);
                    });
                }
                return methods.get(name);
            },
        }),
    };
}

function response() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
}

// Normalize VM-created objects before comparing prototypes across realms.
const plain = value => JSON.parse(JSON.stringify(value));
const normalizedSql = sql => sql.replace(/\s+/g, ' ').trim();

function ownershipWith(db) {
    return loadModule('middleware/ownershipMiddleware.js', { '../config/database': db });
}

function assertScopedLookup(db, resourceId, actorId, clause) {
    assert.equal(db.execute.calls.length, 1);
    const [sql, params] = db.execute.calls[0];
    assert.deepEqual(plain(params), [resourceId, actorId]);
    assert.match(normalizedSql(sql), clause);
}

const ownershipCases = [
    ['getBuildingForLandlord', /b\.building_id = \? AND b\.landlord_id = \?/],
    ['getRoomForLandlord', /r\.room_id = \? AND b\.landlord_id = \?/],
    ['getListingForLandlord', /rl\.listing_id = \? AND b\.landlord_id = \?/],
    ['getBookingForLandlord', /bk\.booking_id = \? AND b\.landlord_id = \?/],
    ['getContractForLandlord', /c\.contract_id = \? AND b\.landlord_id = \?/],
    ['getContractForTenant', /c\.contract_id = \? AND c\.tenant_id = \?/],
    ['getBillForLandlord', /b\.bill_id = \? AND bld\.landlord_id = \? AND c\.room_id = b\.room_id/],
    ['getBillForTenant', /b\.bill_id = \? AND c\.tenant_id = \? AND c\.room_id = b\.room_id/],
];

for (const [method, clause] of ownershipCases) {
    test(`ownership ${method} scopes resource and actor, returning null for a non-owner`, async () => {
        const db = { execute: spy(async () => [[]]) };
        const ownership = ownershipWith(db);
        assert.equal(await ownership[method]('resource-9', 17), null);
        assertScopedLookup(db, 'resource-9', 17, clause);
        const row = { id: 'resource-9' };
        db.execute = spy(async () => [[row]]);
        assert.equal(await ownership[method]('resource-9', 17), row);
    });
}

test('ownership getUserId supports both JWT id shapes without accepting an absent id', () => {
    const ownership = ownershipWith({});
    assert.equal(ownership.getUserId({ user_id: 17 }), 17);
    assert.equal(ownership.getUserId({ userId: 18 }), 18);
    assert.equal(ownership.getUserId({ user_id: 0, userId: 18 }), 0);
    assert.equal(ownership.getUserId({}), null);
    assert.equal(ownership.getUserId(null), null);
});

const propertyCases = [
    ['createRoom', { buildingId: 'building-9', roomNumber: '101' }, {}, 403, 'building-9', /b\.building_id = \? AND b\.landlord_id = \?/],
    ['updateRoom', { basePrice: 1 }, { roomId: 'room-9' }, 404, 'room-9', /r\.room_id = \? AND b\.landlord_id = \?/],
    ['deleteRoom', {}, { roomId: 'room-9' }, 404, 'room-9', /r\.room_id = \? AND b\.landlord_id = \?/],
];

for (const [method, body, params, status, resourceId, clause] of propertyCases) {
    test(`property ${method} denies a different landlord without model writes`, async () => {
        const db = { execute: spy(async () => [[]]) };
        const property = modelMock();
        const controller = loadModule('controllers/propertyController.js', {
            '../models/propertyModel': property.value,
            '../middleware/ownershipMiddleware': ownershipWith(db),
        });
        const res = response();
        await controller[method]({ user: { userId: 17 }, body, params }, res);
        assert.equal(res.statusCode, status);
        assert.equal(typeof res.body.message, 'string');
        assert.deepEqual(property.calls, []);
        assertScopedLookup(db, resourceId, 17, clause);
    });
}

test('property getBuilding preserves the flat building, statistics, rooms API shape', async () => {
    const building = { building_id: 'building-9', landlord_id: 17, name: 'Test building', address_full: 'Test address' };
    const statistics = { total_rooms: 2, occupied_rooms: 1 };
    const rooms = [{ room_id: 31, room_number: '101' }];
    const db = { execute: spy(async () => [[{ building_id: 'building-9', landlord_id: 17 }]]) };
    const property = modelMock({
        getBuildingById: async () => building,
        getBuildingStatistics: async () => statistics,
        getRoomsByBuilding: async () => rooms,
    });
    const controller = loadModule('controllers/propertyController.js', {
        '../models/propertyModel': property.value,
        '../middleware/ownershipMiddleware': ownershipWith(db),
    });
    const res = response();
    await controller.getBuilding({ params: { id: 'building-9' }, user: { user_id: 17 } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(plain(res.body), { ...building, statistics, rooms });
    assert.deepEqual(property.calls, [
        { method: 'getBuildingById', args: ['building-9'] },
        { method: 'getBuildingStatistics', args: ['building-9'] },
        { method: 'getRoomsByBuilding', args: ['building-9'] },
    ]);
    assertScopedLookup(db, 'building-9', 17, /b\.building_id = \? AND b\.landlord_id = \?/);
});

for (const method of ['createListing', 'updateListing', 'deleteListing']) {
    test(`listing ${method} denies a different landlord without reads beyond authorization or writes`, async () => {
        const db = { execute: spy(async () => [[]]), query: spy() };
        const listing = modelMock();
        const controller = loadModule('controllers/listingController.js', {
            '../models/listingModel': listing.value,
            '../config/database': db,
            '../middleware/ownershipMiddleware': ownershipWith(db),
        });
        const res = response();
        await controller[method]({ user: { userId: 17 }, params: { id: 'listing-9' }, body: { room_id: 'room-9', title: 'Test' } }, res);
        assert.equal(res.statusCode, 404);
        assert.deepEqual(listing.calls, []);
        assert.deepEqual(db.query.calls, []);
        assertScopedLookup(db, method === 'createListing' ? 'room-9' : 'listing-9', 17,
            method === 'createListing' ? /r\.room_id = \? AND b\.landlord_id = \?/ : /rl\.listing_id = \? AND b\.landlord_id = \?/);
    });
}

test('listing update rejects moving an owned listing to another room without writing', async () => {
    const db = { execute: spy(async () => [[{ listing_id: 9, room_id: 31 }]]) };
    const listing = modelMock();
    const controller = loadModule('controllers/listingController.js', {
        '../models/listingModel': listing.value,
        '../config/database': db,
        '../middleware/ownershipMiddleware': ownershipWith(db),
    });
    const res = response();
    await controller.updateListing({ user: { user_id: 17 }, params: { id: 9 }, body: { room_id: 32 } }, res);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(listing.calls, []);
});

for (const user of [{ user_id: 17, role: 'tenant' }, { userId: 17, role: 'tenant' }]) {
    test(`tenant contract creation rejects someone else's booking with ${Object.keys(user)[0]}`, async () => {
        const contract = modelMock();
        const property = modelMock();
        const notification = modelMock();
        const booking = modelMock({ findById: async () => ({ booking_id: 9, tenant_id: 18, landlord_id: 20, room_id: 31, status: 'confirmed' }) });
        const controller = loadModule('controllers/contractController.js', {
            '../models/contractModel': contract.value,
            '../models/bookingModel': booking.value,
            '../models/propertyModel': property.value,
            '../models/notificationModel': notification.value,
            '../middleware/ownershipMiddleware': ownershipWith({}),
            '../utils/contractDates': require('../src/utils/contractDates'),
        });
        const res = response();
        await controller.createContractFromBooking({ user, body: { bookingId: 9 } }, res);
        assert.equal(res.statusCode, 403);
        assert.deepEqual(booking.calls, [{ method: 'findById', args: [9] }]);
        assert.deepEqual(contract.calls, []);
        assert.deepEqual(property.calls, []);
        assert.deepEqual(notification.calls, []);
    });
}

function billFixture({ rows = [], contractRow = null, payable = [] } = {}) {
    const db = { execute: spy(async () => [rows]) };
    const bill = modelMock({
        getById: async () => ({ bill_id: 9, room_id: 31, tenant_id: 18, status: 'confirmed' }),
        getPayableBillsForTenant: async () => payable,
    });
    const notification = modelMock();
    const contract = modelMock({ getById: async () => contractRow });
    const axios = { get: spy(), post: spy() };
    const cloudinary = { uploader: { upload: spy() } };
    const formData = spy();
    const fsMock = { readFileSync: spy(), createReadStream: spy(), unlinkSync: spy() };
    const controller = loadModule('controllers/billController.js', {
        '../models/billModel': bill.value,
        '../models/contractModel': contract.value,
        '../models/notificationModel': notification.value,
        '../config/cloudinary': cloudinary,
        '../config/database': db,
        '../middleware/ownershipMiddleware': ownershipWith(db),
        axios,
        'form-data': formData,
        fs: fsMock,
    });
    return { controller, db, bill, contract, notification, axios, cloudinary, formData, fsMock };
}

for (const method of ['getBillDetail']) {
    for (const role of ['landlord', 'tenant']) {
        test(`bill ${method} denies a different ${role} and does not disclose bill or bank data`, async () => {
            const fixture = billFixture();
            const res = response();
            await fixture.controller[method]({ params: { id: 9 }, user: { user_id: 17, role } }, res);
            assert.equal(res.statusCode, 403);
            assert.deepEqual(Object.keys(res.body), ['message']);
            assert.deepEqual(fixture.bill.calls, [{ method: 'getById', args: [9] }]);
            const expectedLookups = 1;
            assert.equal(fixture.db.execute.calls.length, expectedLookups);
            for (const [sql, params] of fixture.db.execute.calls) {
                assert.deepEqual(plain(params), [9, 17]);
                assert.match(normalizedSql(sql), /AND (bld\.landlord_id|c\.tenant_id) = \? AND c\.room_id = b\.room_id/);
            }
            assert.deepEqual(fixture.axios.get.calls, []);
            assert.deepEqual(fixture.axios.post.calls, []);
        });
    }
}

for (const [method, role] of [
    ['approvePayment', 'landlord'],
    ['rejectCashPayment', 'landlord'],
    ['landlordMarkAsPaid', 'landlord'],
]) {
    test(`bill ${method} denies a different ${role} before any write or external service`, async () => {
        const fixture = billFixture();
        const res = response();
        await fixture.controller[method]({
            params: { id: 9 },
            user: { userId: 17, role },
            body: { type: 'electricity', payment_note: 'Test proof' },
            file: { path: 'https://example.invalid/meter.jpg', mimetype: 'image/jpeg' },
        }, res);
        assert.equal(res.statusCode, 404);
        assert.deepEqual(fixture.bill.calls, []);
        assert.deepEqual(fixture.contract.calls, []);
        assertScopedLookup(fixture.db, 9, 17, role === 'tenant' ? /AND c\.tenant_id = \?/ : /AND bld\.landlord_id = \?/);
        assert.deepEqual(fixture.axios.get.calls, []);
        assert.deepEqual(fixture.axios.post.calls, []);
        assert.deepEqual(fixture.cloudinary.uploader.upload.calls, []);
        assert.deepEqual(fixture.formData.calls, []);
        for (const method of Object.values(fixture.fsMock)) assert.deepEqual(method.calls, []);
    });
}

for (const [name, contractRow, status] of [
    ['a missing contract', null, 403],
    ['a contract belonging to another landlord', { room_id: 31, landlord_id: 18, status: 'active', tenant_name: 'A' }, 403],
    ['a contract that is not active', { room_id: 31, landlord_id: 17, status: 'draft', tenant_name: 'A' }, 400],
    ['a contract whose tenant account is gone', { room_id: 31, landlord_id: 17, status: 'active', tenant_name: null }, 400],
]) {
    test(`bill create rejects ${name} without creating a bill`, async () => {
        const fixture = billFixture({ contractRow });
        const res = response();
        await fixture.controller.createBill({ user: { user_id: 17 }, body: { contract_id: 41, billing_month: '2027-01' } }, res);
        assert.equal(res.statusCode, status);
        assert.deepEqual(fixture.bill.calls, []);
        assert.deepEqual(fixture.notification.calls, []);
    });
}

test('cash payment without chosen bills does not fall back to every unpaid bill', async () => {
    const fixture = billFixture({ payable: [{ bill_id: 9, landlord_id: 17 }] });
    const res = response();
    await fixture.controller.payWithCash({ user: { user_id: 18 }, body: { bill_ids: [] } }, res);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(fixture.bill.calls, []);
});

test('cash payment for a bill the tenant cannot pay changes nothing', async () => {
    const fixture = billFixture();
    const res = response();
    await fixture.controller.payWithCash({ user: { user_id: 18 }, body: { bill_ids: [9] } }, res);
    assert.equal(res.statusCode, 400);
    assert.deepEqual(plain(fixture.bill.calls), [{ method: 'getPayableBillsForTenant', args: [18, [9]] }]);
    assert.deepEqual(fixture.notification.calls, []);
});

const webhookSecret = 'test-only-wallet-signature-secret';
const webhookPayload = { transactions: [{ id: 'bank-9', amount: 50000, description: 'TOPUP-17-TEST' }] };
const sign = body => crypto.createHmac('sha256', webhookSecret).update(JSON.stringify(body)).digest('hex');

function webhookFixture(secret = webhookSecret, db = { execute: spy(), getConnection: spy() }) {
    const wallet = modelMock();
    const axios = { get: spy(), post: spy() };
    const controller = loadModule('controllers/walletTopupController.js', {
        crypto,
        axios,
        '../config/database': db,
        '../models/walletTopupModel': wallet.value,
    }, { WALLET_WEBHOOK_SECRET: secret });
    return { controller, db, wallet, axios };
}

for (const [name, secret, body, headers] of [
    ['missing configured secret', '', webhookPayload, { 'x-wallet-signature': sign(webhookPayload) }],
    ['missing signature', webhookSecret, webhookPayload, {}],
    ['malformed short signature', webhookSecret, webhookPayload, { 'x-wallet-signature': 'invalid' }],
    ['bad same-length signature', webhookSecret, webhookPayload, { 'x-wallet-signature': '0'.repeat(64) }],
    ['tampered signed payload', webhookSecret, { transactions: [{ ...webhookPayload.transactions[0], amount: 99999 }] }, { 'x-wallet-signature': sign(webhookPayload) }],
]) {
    test(`wallet webhook rejects ${name} without database access or wallet credit`, async () => {
        const fixture = webhookFixture(secret);
        const res = response();
        await fixture.controller.receiveTopupWebhook({ body, rawBody: Buffer.from(JSON.stringify(body)), get: name => headers[name] }, res);
        assert.equal(res.statusCode, 401);
        assert.deepEqual(fixture.db.execute.calls, []);
        assert.deepEqual(fixture.db.getConnection.calls, []);
        assert.deepEqual(fixture.wallet.calls, []);
        assert.deepEqual(fixture.axios.get.calls, []);
    });
}

test('wallet webhook fails closed when the raw request bytes are unavailable', async () => {
    const fixture = webhookFixture();
    const res = response();
    await fixture.controller.receiveTopupWebhook({ body: webhookPayload, get: () => sign(webhookPayload) }, res);
    assert.equal(res.statusCode, 401);
    assert.deepEqual(fixture.db.execute.calls, []);
    assert.deepEqual(fixture.db.getConnection.calls, []);
});

test('wallet webhook verifies exact raw bytes rather than reserializing the parsed payload', async () => {
    const fixture = webhookFixture();
    const res = response();
    // Semantically identical JSON but different signed bytes must not authenticate.
    const rawBody = Buffer.from(JSON.stringify(webhookPayload, null, 2));
    await fixture.controller.receiveTopupWebhook({ body: webhookPayload, rawBody, get: () => sign(webhookPayload) }, res);
    assert.equal(res.statusCode, 401);
    assert.deepEqual(fixture.db.execute.calls, []);
    assert.deepEqual(fixture.db.getConnection.calls, []);
});

for (const header of ['x-wallet-signature', 'x-webhook-signature']) {
    test(`wallet webhook accepts valid ${header} and credits the matched topup in a transaction`, async () => {
        const topup = { topup_id: 9, user_id: 17, amount: 50000, reference_code: 'TOPUP-17-TEST', status: 'pending', created_at: new Date().toISOString() };
        const connection = {
            beginTransaction: spy(),
            execute: spy(async sql => {
                if (/SELECT topup_id, status/.test(sql)) return [[topup]];
                if (/SELECT topup_id FROM wallet_topups/.test(sql)) return [[]];
                return [{ affectedRows: 1 }];
            }),
            commit: spy(),
            rollback: spy(),
            release: spy(),
        };
        const db = { execute: spy(async () => [[topup]]), getConnection: spy(async () => connection) };
        const fixture = webhookFixture(webhookSecret, db);
        const res = response();
        await fixture.controller.receiveTopupWebhook({ body: webhookPayload, rawBody: Buffer.from(JSON.stringify(webhookPayload)), get: name => name === header ? sign(webhookPayload) : undefined }, res);
        assert.equal(res.statusCode, 200);
        assert.deepEqual(plain(res.body), { success: true, matchedCount: 1, matched: [{ topupId: 9, referenceCode: 'TOPUP-17-TEST', amount: 50000 }] });
        assert.equal(db.execute.calls.length, 1);
        assert.deepEqual(plain(db.execute.calls[0][1]), [50000, 1440]);
        assert.equal(db.getConnection.calls.length, 1);
        assert.equal(connection.beginTransaction.calls.length, 1);
        assert.equal(connection.commit.calls.length, 1);
        assert.equal(connection.rollback.calls.length, 0);
        assert.equal(connection.release.calls.length, 1);
        assert.equal(connection.execute.calls.length, 5);
        const [lock, duplicateCheck, credit, markCredited, transaction] = connection.execute.calls;
        assert.match(normalizedSql(lock[0]), /WHERE topup_id = \? FOR UPDATE$/);
        assert.deepEqual(plain(lock[1]), [9]);
        assert.match(normalizedSql(duplicateCheck[0]), /matched_bank_ref = \? AND topup_id <> \?.*FOR UPDATE$/);
        assert.deepEqual(plain(duplicateCheck[1]), ['bank-9', 9]);
        assert.match(normalizedSql(credit[0]), /^UPDATE users SET wallet_balance = wallet_balance \+ \? WHERE user_id = \?$/);
        assert.deepEqual(plain(credit[1]), [50000, 17]);
        assert.match(normalizedSql(markCredited[0]), /SET status = 'credited'/);
        assert.deepEqual(plain(markCredited[1]), ['bank-9', 'TOPUP-17-TEST', 9]);
        assert.match(normalizedSql(transaction[0]), /^INSERT INTO transactions/);
        assert.deepEqual(plain(transaction[1]).slice(0, 2), ['bank-9', 50000]);
    });
}

for (const [name, listingStatus, body] of [
    ['locked listing', 'locked', { status: 'active' }],
    ['hidden listing', 'hidden', { status: 'active' }],
    ['premium expiry', 'paused', { premium_until: '2099-01-01' }],
    ['listing expiry', 'paused', { expires_at: '2099-01-01' }],
    ['package assignment', 'paused', { package_id: 1 }],
]) {
    test(`listing owner cannot override ${name}`, async () => {
        const db = { execute: spy(async () => [[{ room_id: 31, status: listingStatus }]]) };
        const listing = modelMock();
        const controller = loadModule('controllers/listingController.js', {
            '../models/listingModel': listing.value, '../config/database': db,
            '../middleware/ownershipMiddleware': ownershipWith(db),
        });
        const res = response();
        await controller.updateListing({ user: { user_id: 17 }, params: { id: 9 }, body }, res);
        assert.equal(res.statusCode, 403);
        assert.deepEqual(listing.calls, []);
    });
}

for (const [label, owned, amount, grantError, expected] of [
    ['another landlord', false, 70000, false, 404],
    ['stale quote', true, 80000, false, 409],
    ['grant failure', true, 70000, true, 500],
    ['successful renewal', true, 70000, false, 200],
]) {
    test(`wallet renewal: ${label}`, async () => {
        const connection = { beginTransaction: spy(), commit: spy(), rollback: spy(), release: spy(),
            execute: spy(async (sql, params) => {
                if (sql.includes('FROM room_listings')) {
                    assert.deepEqual(plain(params), [9, 17]);
                    return [owned ? [{status:'paused', room_status:'available'}] : []];
                }
                if (sql.includes('SELECT wallet_balance')) return [[{wallet_balance:90000}]];
                if (sql.includes('UPDATE users')) assert.deepEqual(plain(params), [70000, 17]);
                if (sql.includes('UPDATE room_listings') && grantError) throw Error('write failed');
                return [{affectedRows:1, insertId:12}];
            }) };
        const db = { getConnection: async () => connection };
        const controller = loadModule('controllers/monetizationController.js', {
            axios:{}, crypto, '../config/database':db, '../models/monetizationModel':{},
            '../models/walletTopupModel':{}, '../middleware/ownershipMiddleware':ownershipWith(db),
        });
        const res = response();
        await controller.processPayment({user:{user_id:17}, body:{listingId:9, paymentType:'listing_renewal',
            durationDays:7, amount, paymentMethod:'wallet'}}, res);
        assert.equal(res.statusCode, expected);
        assert.equal(connection.commit.calls.length, expected === 200 ? 1 : 0);
        assert.equal(connection.rollback.calls.length, expected === 200 ? 0 : 1);
        assert.equal(connection.release.calls.length, 1);
        assert.equal(connection.execute.calls.some(([sql]) => sql.includes('UPDATE users')), expected === 500 || expected === 200);
    });
}

test('signed webhook without a bank reference cannot credit funds', async () => {
    const fixture = webhookFixture();
    const body = {transactions:[{amount:50000, description:'TOPUP-17-TEST'}]};
    const res = response();
    await fixture.controller.receiveTopupWebhook({body, rawBody:Buffer.from(JSON.stringify(body)), get:()=>sign(body)},res);
    assert.equal(res.body.matchedCount, 0);
    assert.deepEqual(fixture.db.execute.calls, []);
});
