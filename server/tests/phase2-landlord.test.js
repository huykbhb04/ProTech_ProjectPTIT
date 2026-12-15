'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourceRoot = path.resolve(__dirname, '../src');
const plain = value => JSON.parse(JSON.stringify(value));

function loadModule(relativePath, dependencies) {
    const filename = path.join(sourceRoot, relativePath);
    const module = { exports: {} };
    const context = vm.createContext({
        module, exports: module.exports, Buffer, URLSearchParams, Date,
        console: { error() {}, log() {}, warn() {} },
        require(name) {
            assert.ok(Object.hasOwn(dependencies, name), `Unmocked dependency ${name}`);
            return dependencies[name];
        },
    });
    const wrapper = new vm.Script(`(function(exports, require, module){\n${fs.readFileSync(filename, 'utf8')}\n})`, { filename }).runInContext(context);
    wrapper(module.exports, context.require, module);
    return module.exports;
}

function response() {
    return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

function spy(implementation = async () => undefined) {
    const calls = [];
    const fn = (...args) => { calls.push(args); return implementation(...args); };
    fn.calls = calls;
    return fn;
}

test('landlord statistics returns real monthly and portfolio metrics as numbers', async () => {
    const results = [
        [[{ totalRevenue: '9000000', monthlyRevenue: '3000000', previousMonthRevenue: '2000000' }]],
        [[{ totalRooms: '10', occupiedRooms: '6', vacantRooms: '3' }]],
        [[{ totalBuildings: '2' }]], [[{ totalTenants: '5' }]], [[{ pendingBookings: '4' }]],
        [[{ pendingBills: '3' }]], [[{ openRequests: '2', urgentRequests: '1' }]],
        [[{ month: '2026-11', amount: '2000000' }, { month: '2026-12', amount: '3000000' }]],
        [[{ reputation_score: '87' }]],
    ];
    const db = { execute: spy(async () => results.shift()) };
    const Statistics = loadModule('models/statisticsModel.js', { '../config/database': db });
    const result = await Statistics.getLandlordOverview(17);
    assert.deepEqual(plain(result.stats), {
        totalRevenue: 9000000, monthlyRevenue: 3000000, previousMonthRevenue: 2000000,
        revenueGrowthPercent: 50, totalBuildings: 2, totalRooms: 10, occupiedRooms: 6,
        vacantRooms: 3, occupancyRate: 60, totalTenants: 5, pendingBookings: 4,
        pendingBills: 3, openRequests: 2, urgentRequests: 1, reputationScore: 87,
    });
    assert.deepEqual(plain(result.revenueTrend), [{ month: '2026-11', amount: 2000000 }, { month: '2026-12', amount: 3000000 }]);
    assert.equal(db.execute.calls.length, 9);
    for (const [, params] of db.execute.calls) assert.deepEqual(plain(params), [17]);
});

test('statistics growth is null when previous month has no revenue', async () => {
    const results = [
        [[{ totalRevenue: 5, monthlyRevenue: 5, previousMonthRevenue: 0 }]], [[{ totalRooms: 0, occupiedRooms: 0, vacantRooms: 0 }]],
        [[{}]], [[{}]], [[{}]], [[{}]], [[{}]], [[]], [[{}]],
    ];
    const Statistics = loadModule('models/statisticsModel.js', { '../config/database': { execute: async () => results.shift() } });
    const result = await Statistics.getLandlordOverview(17);
    assert.equal(result.stats.revenueGrowthPercent, null);
    assert.equal(result.stats.occupancyRate, 0);
});

test('complete booking requires ownership, confirmed status and past appointment', async () => {
    const updateStatusIfCurrent = spy(async () => true);
    const controller = loadModule('controllers/bookingController.js', {
        '../models/bookingModel': { findById: async () => ({ booking_id: 9, landlord_id: 17, status: 'confirmed', booking_date: '2020-01-01', booking_time: '10:00:00' }), updateStatusIfCurrent },
        '../models/notificationModel': {}, '../models/propertyModel': {}, '../config/database': {},
        '../middleware/ownershipMiddleware': { getUserId: user => user.user_id },
        '../utils/vietnamTime': require('../src/utils/vietnamTime'),
    });
    const res = response();
    await controller.completeBooking({ params: { id: 9 }, user: { user_id: 17 } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(plain(updateStatusIfCurrent.calls[0]), [9, 'completed', 'confirmed']);
});

test('complete booking rejects foreign landlord without status update', async () => {
    const updateStatusIfCurrent = spy();
    const controller = loadModule('controllers/bookingController.js', {
        '../models/bookingModel': { findById: async () => ({ landlord_id: 18, status: 'confirmed' }), updateStatusIfCurrent },
        '../models/notificationModel': {}, '../models/propertyModel': {}, '../config/database': {},
        '../middleware/ownershipMiddleware': { getUserId: user => user.user_id },
        '../utils/vietnamTime': require('../src/utils/vietnamTime'),
    });
    const res = response();
    await controller.completeBooking({ params: { id: 9 }, user: { user_id: 17 } }, res);
    assert.equal(res.statusCode, 404);
    assert.equal(updateStatusIfCurrent.calls.length, 0);
});
