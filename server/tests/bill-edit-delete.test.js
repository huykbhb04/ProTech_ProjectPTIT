'use strict';

// Landlord editing and deleting an invoice that is not paid yet.

const test = require('node:test');
const assert = require('node:assert/strict');

function stubModule(request, exports) {
    const filename = require.resolve(request);
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
}

let stored;
let calls;
let laterBill;

const baseBill = () => ({
    bill_id: 5, contract_id: 3, tenant_id: 9, landlord_id: 4, room_number: 'P101', status: 'confirmed',
    billing_month: '2026-12-01', due_date: '2027-01-21', service_fees: '{"Internet":100000}',
    electricity_old: 60, electricity_new: 90, water_old: 47, water_new: 130,
});

// Every reading is billed at 3.500 d per kWh and 20.000 d per m3.
const invoiceFor = (input) => {
    const electricity = { old: 60, new: Number(input.electricity_new), consumption: Number(input.electricity_new) - 60 };
    const water = { old: 47, new: Number(input.water_new), consumption: Number(input.water_new) - 47 };
    electricity.amount = electricity.consumption * 3500;
    water.amount = water.consumption * 20000;
    const errors = water.consumption < 0 ? ['Số nước mới không thể nhỏ hơn số cũ.'] : [];
    return { billing_month: input.billing_month, room_rent: Number(input.room_rent), electricity, water, errors, existing_bill_id: null, service_fees: {} };
};

function load() {
    stubModule('../src/models/billModel', {
        EDITABLE_STATUSES: ['confirmed', 'overdue'],
        normalizeServiceFees: (raw) => JSON.parse(raw || '{}'),
        buildInvoice: async (contract, input, excludeId) => { calls.push(['build', excludeId]); return invoiceFor(input); },
        hasLaterBill: async () => laterBill,
        updateInvoice: async (id, data) => { calls.push(['update', id, data.due_date, data.invoice.total]); return true; },
        deleteUnpaid: async (id) => { calls.push(['delete', id]); return true; },
        expirePaymentIntents: async (tenantId, id) => { calls.push(['expire', tenantId, id]); return 1; },
    });
    stubModule('../src/models/contractModel', { getById: async () => ({ contract_id: 3 }) });
    stubModule('../src/models/notificationModel', {
        create: async (userId, title, message) => { calls.push(['notify', userId, title, message]); },
    });
    stubModule('../src/middleware/ownershipMiddleware', {
        getUserId: (user) => user.user_id,
        getBillForLandlord: async (id, landlordId) => (stored && Number(id) === stored.bill_id && landlordId === stored.landlord_id ? stored : null),
        getBillForTenant: async () => null,
    });
    delete require.cache[require.resolve('../src/controllers/billController')];
    return require('../src/controllers/billController');
}

function run(handler, { body = {}, id = '5', userId = 4 } = {}) {
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    return handler({ params: { id }, body, user: { user_id: userId, role: 'landlord' } }, res).then(() => res);
}

const goodEdit = { electricity_new: 100, water_new: 135, room_rent: 3600000, due_date: '2027-02-01' };

test.beforeEach(() => {
    stored = baseBill();
    calls = [];
    laterBill = false;
});

test('editing saves the recalculated invoice, expires old QR codes and tells the tenant', async () => {
    const { updateBill } = load();
    const res = await run(updateBill, { body: goodEdit });

    assert.equal(res.code, 200);
    // 3.600.000 + 40 kWh * 3.500 + 88 m3 * 20.000 + 100.000 service fee
    assert.equal(res.body.total, 3600000 + 140000 + 1760000 + 100000);
    assert.deepEqual(calls.map((c) => c[0]), ['build', 'update', 'expire', 'notify']);
    assert.equal(calls[0][1], 5, 'the invoice being edited must not count as a duplicate of itself');
    assert.equal(calls[3][1], 9);
});

test('an invoice the tenant already reported paying cannot be edited or deleted', async () => {
    const { updateBill, deleteBill } = load();
    stored.status = 'pending_approval';
    for (const handler of [updateBill, deleteBill]) {
        const res = await run(handler, { body: goodEdit });
        assert.equal(res.code, 409);
        assert.match(res.body.message, /Chưa nhận được tiền/);
    }
    assert.deepEqual(calls.filter((c) => ['update', 'delete'].includes(c[0])), []);
});

test('a paid invoice cannot be edited or deleted', async () => {
    const { updateBill, deleteBill } = load();
    stored.status = 'paid';
    for (const handler of [updateBill, deleteBill]) {
        const res = await run(handler, { body: goodEdit });
        assert.equal(res.code, 409);
    }
    assert.deepEqual(calls.filter((c) => ['update', 'delete'].includes(c[0])), []);
});

test("another landlord's invoice is not found", async () => {
    const { updateBill, deleteBill } = load();
    for (const handler of [updateBill, deleteBill]) {
        const res = await run(handler, { body: goodEdit, userId: 99 });
        assert.equal(res.code, 404);
    }
});

test('meter readings are locked once the next month has been invoiced, but rent and due date can change', async () => {
    const { updateBill } = load();
    laterBill = true;

    const meters = await run(updateBill, { body: goodEdit });
    assert.equal(meters.code, 409);
    assert.match(meters.body.message, /kỳ sau/);

    const rentOnly = await run(updateBill, { body: { ...goodEdit, electricity_new: 90, water_new: 130 } });
    assert.equal(rentOnly.code, 200);
});

test('a new due date cannot be in the past, but an unchanged overdue one can stay', async () => {
    const { updateBill } = load();
    const past = await run(updateBill, { body: { ...goodEdit, due_date: '2020-01-01' } });
    assert.equal(past.code, 400);

    stored.due_date = '2020-01-01';
    stored.status = 'overdue';
    const unchanged = await run(updateBill, { body: { ...goodEdit, due_date: '2020-01-01' } });
    assert.equal(unchanged.code, 200);
});

test('invalid readings are rejected with the reason', async () => {
    const { updateBill } = load();
    const res = await run(updateBill, { body: { ...goodEdit, water_new: 10 } });
    assert.equal(res.code, 400);
    assert.match(res.body.message, /nước mới/);
    assert.deepEqual(calls.filter((c) => c[0] === 'update'), []);
});

test('deleting removes the invoice, expires QR codes first and tells the tenant', async () => {
    const { deleteBill } = load();
    const res = await run(deleteBill);

    assert.equal(res.code, 200);
    assert.deepEqual(calls.map((c) => c[0]), ['expire', 'delete', 'notify']);
});
