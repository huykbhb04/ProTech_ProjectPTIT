'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourceRoot = path.resolve(__dirname, '../src');
const plain = value => JSON.parse(JSON.stringify(value));
const normalizedSql = sql => sql.replace(/\s+/g, ' ').trim();

function loadModule(relativePath, dependencies) {
    const filename = path.join(sourceRoot, relativePath);
    const module = { exports: {} };
    const context = vm.createContext({
        module,
        exports: module.exports,
        Buffer,
        URLSearchParams,
        Date,
        console: { error() {}, log() {}, warn() {} },
        require(name) {
            // The price rules are plain functions, so the real module is used.
            if (name === '../utils/contractPrices') return require('../src/utils/contractPrices');
            assert.ok(Object.hasOwn(dependencies, name), `Unmocked dependency ${name} in ${relativePath}`);
            return dependencies[name];
        },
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

function response() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
}

function propertyController({ property = {}, building = null, room = null } = {}) {
    const ownership = {
        getUserId: user => user?.user_id ?? user?.userId ?? null,
        getBuildingForLandlord: spy(async () => building),
        getRoomForLandlord: spy(async () => room),
    };
    const controller = loadModule('controllers/propertyController.js', {
        '../models/propertyModel': property,
        '../middleware/ownershipMiddleware': ownership,
    });
    return { controller, ownership };
}

const validRoom = {
    buildingId: 41,
    roomNumber: '101',
    floor: 1,
    area: 25,
    basePrice: 3000000,
    electricityPrice: 3500,
    waterPrice: 20000,
    servicePrice: 100000,
};

test('property routes expose authenticated building update and archive endpoints', () => {
    const registrations = [];
    const router = {};
    for (const method of ['use', 'get', 'post', 'put', 'delete']) {
        router[method] = (...args) => { registrations.push([method, ...args]); return router; };
    }
    const controller = {
        createBuilding() {}, getMyBuildings() {}, getBuilding() {}, updateBuilding() {}, archiveBuilding() {},
        createRoom() {}, updateRoom() {}, getAvailableRoomsAll() {}, getRoomDetails() {}, deleteRoom() {}, getRooms() {},
    };
    const protect = () => {};
    const landlordOnly = () => {};
    const exported = loadModule('routes/propertyRoutes.js', {
        express: { Router: () => router },
        '../controllers/propertyController': controller,
        '../middleware/authMiddleware': { protect, landlordOnly },
    });

    assert.equal(exported, router);
    assert.deepEqual(registrations[0], ['use', protect, landlordOnly]);
    assert.ok(registrations.some(call => call[0] === 'put' && call[1] === '/buildings/:id' && call[2] === controller.updateBuilding));
    assert.ok(registrations.some(call => call[0] === 'delete' && call[1] === '/buildings/:id' && call[2] === controller.archiveBuilding));
});

test('updateBuilding rejects a cross-owner request without model access', async () => {
    const updateBuilding = spy();
    const getBuildingById = spy();
    const { controller, ownership } = propertyController({ property: { updateBuilding, getBuildingById } });
    const res = response();

    await controller.updateBuilding({ params: { id: 41 }, user: { userId: 17 }, body: { name: 'Other owner building' } }, res);

    assert.equal(res.statusCode, 404);
    assert.deepEqual(plain(ownership.getBuildingForLandlord.calls), [[41, 17]]);
    assert.equal(updateBuilding.calls.length, 0);
    assert.equal(getBuildingById.calls.length, 0);
});

test('updateBuilding forwards only the supported mutable fields', async () => {
    const saved = { building_id: 41, landlord_id: 17, name: 'Updated building' };
    const updateBuilding = spy(async () => true);
    const getBuildingById = spy(async () => saved);
    const { controller } = propertyController({
        building: { building_id: 41, landlord_id: 17 },
        property: { updateBuilding, getBuildingById },
    });
    const res = response();
    const allowed = {
        name: 'Updated building',
        address: '1 Test Street',
        type: 'apartment',
        description: 'Updated description',
        totalFloors: 4,
        coordinates: { lat: 10.1, lng: 106.2 },
    };

    await controller.updateBuilding({
        params: { id: 41 },
        user: { user_id: 17 },
        body: { ...allowed, landlordId: 999, landlord_id: 999, archived_at: 'now', room_count: 999, unexpected: true },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(plain(updateBuilding.calls), [[41, allowed]]);
    assert.deepEqual(plain(getBuildingById.calls), [[41]]);
    assert.deepEqual(plain(res.body), saved);
});

test('property model updateBuilding keeps untrusted columns out of SQL', async () => {
    const db = { execute: spy(async () => [{ affectedRows: 1 }]) };
    const Property = loadModule('models/propertyModel.js', { '../config/database': db });

    assert.equal(await Property.updateBuilding(41, {
        name: 'Safe name', address: 'Safe address', description: '',
        landlordId: 999, landlord_id: 999, archived_at: 'now', unknown: 'ignored',
    }), true);

    assert.equal(db.execute.calls.length, 1);
    const [sql, params] = db.execute.calls[0];
    const normalized = normalizedSql(sql);
    assert.match(normalized, /^UPDATE buildings SET name = \?, address_full = \?, description = \? WHERE building_id = \? AND archived_at IS NULL$/);
    assert.doesNotMatch(normalized, /landlord|unknown|archived_at = \?/);
    assert.deepEqual(plain(params), ['Safe name', 'Safe address', null, 41]);
});

for (const [label, dependencies] of [
    ['an active contract', { roomCount: 1, activeContracts: 1, activeBookings: 0, openBills: 0 }],
    ['a pending or confirmed booking', { roomCount: 1, activeContracts: 0, activeBookings: 1, openBills: 0 }],
    ['an unpaid or pending bill', { roomCount: 1, activeContracts: 0, activeBookings: 0, openBills: 1 }],
]) {
    test(`archiveBuilding rejects a building with ${label}`, async () => {
        const getBuildingDependencies = spy(async () => dependencies);
        const archiveBuilding = spy();
        const { controller } = propertyController({
            building: { building_id: 41, landlord_id: 17 },
            property: { getBuildingDependencies, archiveBuilding },
        });
        const res = response();

        await controller.archiveBuilding({ params: { id: '41' }, user: { user_id: 17 } }, res);

        assert.equal(res.statusCode, 409);
        assert.deepEqual(plain(res.body.dependencies), dependencies);
        assert.deepEqual(plain(getBuildingDependencies.calls), [['41']]);
        assert.equal(archiveBuilding.calls.length, 0);
    });
}

test('archiveBuilding archives an empty building', async () => {
    const dependencies = { roomCount: 0, activeContracts: 0, activeBookings: 0, openBills: 0 };
    const getBuildingDependencies = spy(async () => dependencies);
    const archiveBuilding = spy(async () => true);
    const { controller } = propertyController({
        building: { building_id: 41, landlord_id: 17 },
        property: { getBuildingDependencies, archiveBuilding },
    });
    const res = response();

    await controller.archiveBuilding({ params: { id: '41' }, user: { userId: 17 } }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(plain(getBuildingDependencies.calls), [['41']]);
    assert.deepEqual(plain(archiveBuilding.calls), [['41']]);
    assert.deepEqual(plain(res.body), { message: 'Đã lưu trữ tòa nhà', buildingId: 41 });
});

test('archiveBuilding soft-archives a building with only inactive room inventory', async () => {
    const dependencies = { roomCount: 2, activeContracts: 0, activeBookings: 0, openBills: 0 };
    const archiveBuilding = spy(async () => true);
    const { controller } = propertyController({
        building: { building_id: 41, landlord_id: 17 },
        property: { getBuildingDependencies: async () => dependencies, archiveBuilding },
    });
    const res = response();

    await controller.archiveBuilding({ params: { id: '41' }, user: { user_id: 17 } }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(plain(archiveBuilding.calls), [['41']]);
});

test('createRoom rejects a duplicate room number in the same building', async () => {
    const roomNumberExists = spy(async () => true);
    const createRoom = spy();
    const { controller } = propertyController({
        building: { building_id: 41, landlord_id: 17 },
        property: { roomNumberExists, createRoom },
    });
    const res = response();

    await controller.createRoom({ user: { user_id: 17 }, body: validRoom }, res);

    assert.equal(res.statusCode, 409);
    assert.deepEqual(plain(roomNumberExists.calls), [[41, '101']]);
    assert.equal(createRoom.calls.length, 0);
});

for (const [field, value] of [
    ['floor', 0],
    ['floor', 1.5],
    ['area', 0],
    ['area', 'not-a-number'],
    ['basePrice', -1],
    ['electricityPrice', -1],
    ['waterPrice', Infinity],
    ['servicePrice', -0.01],
]) {
    test(`createRoom rejects invalid numeric input ${field}=${String(value)}`, async () => {
        const roomNumberExists = spy();
        const createRoom = spy();
        const { controller, ownership } = propertyController({
            building: { building_id: 41, landlord_id: 17 },
            property: { roomNumberExists, createRoom },
        });
        const res = response();

        await controller.createRoom({ user: { user_id: 17 }, body: { ...validRoom, [field]: value } }, res);

        assert.equal(res.statusCode, 400);
        assert.equal(ownership.getBuildingForLandlord.calls.length, 0);
        assert.equal(roomNumberExists.calls.length, 0);
        assert.equal(createRoom.calls.length, 0);
    });
}

for (const [field, value] of [
    ['roomNumber', '102'],
    ['basePrice', 3500000],
    ['status', 'maintenance'],
]) {
    test(`updateRoom rejects changing ${field} on an occupied room`, async () => {
        const updateRoom = spy();
        const roomNumberExists = spy();
        const { controller } = propertyController({
            room: { room_id: 7, building_id: 41, status: 'occupied' },
            property: { updateRoom, roomNumberExists },
        });
        const res = response();

        await controller.updateRoom({ params: { roomId: '7' }, user: { userId: 17 }, body: { [field]: value } }, res);

        assert.equal(res.statusCode, 409);
        assert.equal(updateRoom.calls.length, 0);
        assert.equal(roomNumberExists.calls.length, 0);
    });
}

test('updateRoom allows occupied-room description, images and amenities changes only', async () => {
    const updateRoom = spy();
    const { controller } = propertyController({
        room: { room_id: 7, building_id: 41, status: 'occupied' },
        property: { updateRoom },
    });
    const res = response();
    const allowed = { description: 'Fresh paint', images: ['room.jpg'], amenities: { wifi: true } };

    await controller.updateRoom({
        params: { roomId: '7' },
        user: { user_id: 17 },
        body: { ...allowed, buildingId: 999, landlordId: 999, unexpected: true },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(plain(updateRoom.calls), [['7', allowed]]);
});

for (const [label, dependencies] of [
    ['an active contract', { activeContracts: 1, activeBookings: 0, openBills: 0, listingHistory: 0 }],
    ['a pending or confirmed booking', { activeContracts: 0, activeBookings: 1, openBills: 0, listingHistory: 0 }],
    ['an unpaid or pending bill', { activeContracts: 0, activeBookings: 0, openBills: 1, listingHistory: 0 }],
    ['listing history', { activeContracts: 0, activeBookings: 0, openBills: 0, listingHistory: 1 }],
]) {
    test(`deleteRoom rejects a room with ${label}`, async () => {
        const getRoomDependencies = spy(async () => dependencies);
        const deleteRoom = spy();
        const { controller } = propertyController({
            room: { room_id: 7, building_id: 41, status: 'available' },
            property: { getRoomDependencies, deleteRoom },
        });
        const res = response();

        await controller.deleteRoom({ params: { roomId: '7' }, user: { user_id: 17 } }, res);

        assert.equal(res.statusCode, 409);
        assert.deepEqual(plain(res.body.dependencies), dependencies);
        assert.deepEqual(plain(getRoomDependencies.calls), [['7']]);
        assert.equal(deleteRoom.calls.length, 0);
    });
}

test('deleteRoom deletes a never-used available room', async () => {
    const dependencies = { activeContracts: 0, activeBookings: 0, openBills: 0, listingHistory: 0 };
    const deleteRoom = spy();
    const { controller } = propertyController({
        room: { room_id: 7, building_id: 41, status: 'available' },
        property: { getRoomDependencies: async () => dependencies, deleteRoom },
    });
    const res = response();

    await controller.deleteRoom({ params: { roomId: '7' }, user: { userId: 17 } }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(plain(deleteRoom.calls), [['7']]);
});

test('property dependency queries include active workflow statuses and listing history', async () => {
    const results = [
        [[{ roomCount: '2', activeContracts: '1', activeBookings: '1', openBills: '1' }]],
        [[{ activeContracts: '1', activeBookings: '1', openBills: '1', listingHistory: '1' }]],
    ];
    const db = { execute: spy(async () => results.shift()) };
    const Property = loadModule('models/propertyModel.js', { '../config/database': db });

    assert.deepEqual(plain(await Property.getBuildingDependencies(41)), {
        roomCount: 2, activeContracts: 1, activeBookings: 1, openBills: 1,
    });
    assert.deepEqual(plain(await Property.getRoomDependencies(7)), {
        activeContracts: 1, activeBookings: 1, openBills: 1, listingHistory: 1,
    });
    assert.equal(db.execute.calls.length, 2);

    const buildingSql = normalizedSql(db.execute.calls[0][0]);
    const roomSql = normalizedSql(db.execute.calls[1][0]);
    for (const sql of [buildingSql, roomSql]) {
        assert.match(sql, /c\.status IN \('draft','signed_by_tenant','active'\)/);
        assert.match(sql, /bk\.status IN \('pending','confirmed'\)/);
        assert.match(sql, /bl\.status IN \('pending','confirmed','pending_approval','overdue'\)/);
    }
    assert.match(roomSql, /COUNT\(DISTINCT rl\.listing_id\) AS listingHistory/);
    assert.deepEqual(plain(db.execute.calls.map(([, params]) => params)), [[41], [7]]);
});
