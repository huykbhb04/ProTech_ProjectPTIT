'use strict';

// SePay Payment Gateway: the IPN endpoint and the order-status check.
// Payload shape: https://developer.sepay.vn/en/cong-thanh-toan/IPN

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SEPAY_MERCHANT_ID = 'SP-TEST-EXAMPLE';
process.env.SEPAY_SECRET_KEY = 'test-merchant-key';
process.env.SEPAY_IPN_SECRET = 'test-ipn-secret';

function stubModule(request, exports) {
    const filename = require.resolve(request);
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
}

let topup;
let intent;
let walletCredits;
let paidBills;
let orderResponse;

function reset() {
    walletCredits = [];
    paidBills = [];
    topup = {
        topup_id: 11, user_id: 7, amount: '50000.00', status: 'pending',
        payment_method: 'vietqr', reference_code: 'TOPUP-7-1-ABC123', created_at: new Date().toISOString(),
    };
    intent = {
        intent_id: 21, tenant_id: 9, amount: '1500000.00', status: 'pending', method: 'vietqr',
        bill_ids: '[31]', reference_code: 'BILLPAY-9-1-DEF456', created_at: new Date().toISOString(),
    };
}

async function execute(sql, params = []) {
    if (sql.includes('FROM wallet_topups WHERE reference_code')) return [params[0] === topup.reference_code ? [topup] : []];
    if (sql.includes('FROM bill_payment_intents WHERE reference_code')) return [params[0] === intent.reference_code ? [intent] : []];
    if (sql.includes('matched_bank_ref = ? AND')) return [[]];
    if (sql.includes('FROM wallet_topups')) return [[topup]];
    if (sql.includes('FROM bill_payment_intents')) return [[intent]];
    if (sql.includes('FROM bills')) return [[{ bill_id: 31, total_amount: '1500000.00', landlord_id: 4 }]];
    if (sql.includes('UPDATE users SET wallet_balance')) walletCredits.push({ userId: params[1], amount: Number(params[0]) });
    if (sql.includes('UPDATE bills')) paidBills.push(params[params.length - 1]);
    if (sql.includes('UPDATE wallet_topups') && sql.includes("'credited'")) topup.status = 'credited';
    if (sql.includes('UPDATE bill_payment_intents') && sql.includes("'credited'")) intent.status = 'credited';
    return [{ affectedRows: 1 }];
}

stubModule('../src/config/database', {
    execute,
    getConnection: async () => ({
        execute,
        beginTransaction: async () => {},
        commit: async () => {},
        rollback: async () => {},
        release() {},
    }),
});
stubModule('sepay-pg-node', {
    SePayPgClient: class {
        order = { retrieve: async () => ({ data: orderResponse }) };
    },
});

const express = require('express');
const gateway = require('../src/services/paymentGateway');

let server;
let url;

test.before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/payments', require('../src/routes/sepayIpnRoutes'));
    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    url = `http://127.0.0.1:${server.address().port}/api/payments/sepay-ipn`;
});
test.after(() => server.close());
test.beforeEach(reset);

function paid(invoice, amount, overrides = {}) {
    return {
        notification_type: 'ORDER_PAID',
        order: { order_invoice_number: invoice, order_amount: amount, order_status: 'CAPTURED' },
        transaction: { transaction_id: `tx-${invoice}`, transaction_status: 'APPROVED' },
        ...overrides,
    };
}

async function send(body, secret = 'test-ipn-secret') {
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(secret === null ? {} : { 'X-Secret-Key': secret }) },
        body: JSON.stringify(body),
    });
    return response.status;
}

test('a request without the right secret is refused and credits nothing', async () => {
    assert.equal(await send(paid(topup.reference_code, '50000.00'), null), 401);
    assert.equal(await send(paid(topup.reference_code, '50000.00'), 'wrong'), 401);
    assert.deepEqual(walletCredits, []);
});

test('with no secret configured every request is refused', async () => {
    delete process.env.SEPAY_IPN_SECRET;
    try {
        assert.equal(await send(paid(topup.reference_code, '50000.00'), ''), 401);
    } finally {
        process.env.SEPAY_IPN_SECRET = 'test-ipn-secret';
    }
});

test('a paid top-up credits the wallet once, however often SePay reports it', async () => {
    assert.equal(await send(paid(topup.reference_code, '50000.00')), 200);
    assert.equal(await send(paid(topup.reference_code, '50000.00')), 200);
    assert.deepEqual(walletCredits, [{ userId: 7, amount: 50000 }]);
});

test('a paid bill marks the bill paid and credits the landlord', async () => {
    assert.equal(await send(paid(intent.reference_code, '1500000.00')), 200);
    assert.deepEqual(paidBills, [31]);
    assert.deepEqual(walletCredits, [{ userId: 4, amount: 1500000 }]);
});

test('an amount that differs from the order credits nothing', async () => {
    assert.equal(await send(paid(topup.reference_code, '1000.00')), 400);
    assert.equal(await send(paid(intent.reference_code, '1000.00')), 400);
    assert.deepEqual(walletCredits, []);
});

test('an unknown order is reported as not found', async () => {
    assert.equal(await send(paid('TOPUP-0-0-NOPE', '50000.00')), 404);
});

test('a notification other than ORDER_PAID is acknowledged and ignored', async () => {
    const body = paid(topup.reference_code, '50000.00', { notification_type: 'TRANSACTION_VOID' });
    assert.equal(await send(body), 200);
    assert.deepEqual(walletCredits, []);
});

test('a CAPTURED order counts as paid', () => {
    assert.equal(gateway.isSepayOrderPaid({ order_status: 'CAPTURED' }), true);
    assert.equal(gateway.isSepayOrderPaid({ order_status: 'CANCELLED' }), false);
});

test('order detail is read from inside the "data" envelope when there is one', async () => {
    orderResponse = { data: { order_status: 'CAPTURED', order_amount: '50000.00' } };
    assert.equal((await gateway.retrieveSepayOrder('X')).order_status, 'CAPTURED');
    orderResponse = { order_status: 'CAPTURED' };
    assert.equal((await gateway.retrieveSepayOrder('X')).order_status, 'CAPTURED');
});
