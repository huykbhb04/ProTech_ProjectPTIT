'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourceRoot = path.resolve(__dirname, '../src');

function loadModule(relativePath, dependencies) {
    const filename = path.join(sourceRoot, relativePath);
    const module = { exports: {} };
    const context = vm.createContext({
        module, exports: module.exports, Buffer, Date,
        console: { error() {}, log() {}, warn() {} },
        require(name) {
            // The price rules are plain functions, so the real module is used.
            if (name === '../utils/contractPrices') return require('../src/utils/contractPrices');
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

const template = {
    key: 'room-rental-vn', name: 'Mẫu thuê phòng', description: 'Mẫu',
    sections: [{ heading: 'Điều 1', body: 'Nội dung' }]
};

function controllerWith(overrides = {}) {
    const calls = { createDraft: [], updateDraft: [], saveSignature: [] };
    const controller = loadModule('controllers/contractController.js', {
        '../models/contractModel': {
            getLandlordCreationOptions: async () => [],
            getBuildingById: async id => ({ building_id: id, landlord_id: 17 }),
            getRoomById: async id => ({ room_id: id, building_id: 41, base_price: 3000000, status: 'available' }),
            getTenantForRoom: async () => ({ user_id: 55 }),
            hasDraftOrActive: async () => false,
            createDraft: async payload => { calls.createDraft.push(payload); return 91; },
            updateDraft: async (id, payload) => { calls.updateDraft.push([id, payload]); return true; },
            saveSignature: async (id, role, signature) => { calls.saveSignature.push([id, role, signature]); return true; },
        },
        '../models/bookingModel': { findById: async () => ({ booking_id: 7, landlord_id: 17, room_id: 9, tenant_id: 55, status: 'completed' }) },
        '../models/propertyModel': { getBuildingById: async id => ({ building_id: id, landlord_id: 17 }), getRoomById: async id => ({ room_id: id, building_id: 41, base_price: 3000000 }) },
        '../models/notificationModel': { create: async () => {} },
        '../middleware/ownershipMiddleware': {
            getUserId: user => user.user_id || user.userId,
            getContractForLandlord: async () => ({ contract_id: 91, status: 'draft' }),
            getContractForTenant: async () => ({ contract_id: 91, status: 'draft' }),
        },
        '../config/contractTemplates': { CONTRACT_TEMPLATES: [template], cloneTemplate: value => JSON.parse(JSON.stringify(value)) },
        '../utils/contractDates': require('../src/utils/contractDates'),
        ...overrides,
    });
    return { controller, calls };
}

const validPayload = {
    buildingId: 41, roomId: 9, tenantId: 55, bookingId: 7,
    templateKey: 'room-rental-vn', start_date: '2026-01-01', end_date: '2027-01-01',
    monthly_price: 3000000, deposit_amount: 3000000, contract_content: template,
};

test('contract templates expose the recommended Vietnamese room-rental template', () => {
    const config = require('../src/config/contractTemplates');
    assert.equal(config.CONTRACT_TEMPLATES[0].key, 'room-rental-vn');
    assert.ok(config.CONTRACT_TEMPLATES[0].sections.length >= 5);
});

test('landlord contract creation validates building and room relationship before writing', async () => {
    const { controller, calls } = controllerWith({
        '../models/propertyModel': { getBuildingById: async () => ({ building_id: 41, landlord_id: 99 }), getRoomById: async () => ({ room_id: 9, building_id: 41 }) },
    });
    const res = response();
    await controller.createLandlordContract({ user: { user_id: 17 }, body: validPayload }, res);
    assert.equal(res.statusCode, 404);
    assert.equal(calls.createDraft.length, 0);
});

test('landlord contract creation creates a draft from selected template and booking', async () => {
    const { controller, calls } = controllerWith();
    const res = response();
    await controller.createLandlordContract({ user: { user_id: 17 }, body: validPayload }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.contractId, 91);
    assert.equal(calls.createDraft[0].buildingId, 41);
    assert.equal(calls.createDraft[0].template_key, 'room-rental-vn');
});

test('draft update is restricted to owned draft and forwards full editable content', async () => {
    const { controller, calls } = controllerWith();
    const res = response();
    await controller.updateDraftContract({ params: { id: '91' }, user: { user_id: 17 }, body: {
        start_date: '2026-02-01', end_date: '2027-02-01', monthly_price: 3200000, deposit_amount: 3200000,
        template_key: null, contract_content: { sections: [{ heading: 'Tùy chỉnh', body: 'Nội dung mới' }] }
    } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(calls.updateDraft.length, 1);
});

test('signature endpoint accepts only a bounded PNG data URL', async () => {
    const { controller, calls } = controllerWith();
    const res = response();
    await controller.saveTenantSignature({ params: { id: '91' }, user: { user_id: 55 }, body: { signature: 'not-an-image' } }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(calls.saveSignature.length, 0);

    const validSignature = `data:image/png;base64,${Buffer.from('signature').toString('base64')}`;
    const validRes = response();
    await controller.saveTenantSignature({ params: { id: '91' }, user: { user_id: 55 }, body: { signature: validSignature } }, validRes);
    assert.equal(validRes.statusCode, 200);
    assert.deepEqual(calls.saveSignature[0].slice(0, 2), ['91', 'tenant']);
});
