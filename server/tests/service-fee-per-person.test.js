'use strict';

// The service fee is charged per person per month: 3 people pay it 3 times.

const test = require('node:test');
const assert = require('node:assert/strict');

function stubModule(request, exports) {
    const filename = require.resolve(request);
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
}

// No configured utility prices, no earlier invoices: every lookup comes back empty.
stubModule('../src/config/database', { execute: async () => [[]] });
const Bill = require('../src/models/billModel');
const { applyContractPrices, headcount } = require('../src/utils/contractPrices');

const contract = (extra = {}) => ({
    contract_id: 3, room_id: 8, landlord_id: 4, monthly_price: 3000000,
    handover_electricity_index: 0, handover_water_index: 0,
    service_commitments: { service: { price: 100000 } },
    additional_services: [{ name: 'Wifi', price: 50000, included: true }],
    ...extra,
});
const readings = { billing_month: '2027-01-01', electricity_new: 10, water_new: 2 };

test('an invoice charges the service fee once per person', async () => {
    const invoice = await Bill.buildInvoice(contract({ occupants: 3 }), readings);

    assert.deepEqual(invoice.errors, []);
    assert.equal(invoice.service_fees['Phí dịch vụ (3 người)'], 300000);
    assert.equal(invoice.service_fees.Wifi, 50000, 'other extras are per room, not per person');
    assert.equal(invoice.service_total, 350000);
    assert.equal(invoice.total, 3000000 + invoice.electricity.amount + invoice.water.amount + 350000);
});

test('a contract without a headcount is billed for one person', async () => {
    for (const occupants of [undefined, null, 0, 'x']) {
        const invoice = await Bill.buildInvoice(contract({ occupants }), readings);
        assert.equal(invoice.service_fees['Phí dịch vụ (1 người)'], 100000);
    }
});

test('no service fee, no line', async () => {
    const invoice = await Bill.buildInvoice(contract({ occupants: 4, service_commitments: {} }), readings);
    assert.deepEqual(Object.keys(invoice.service_fees), ['Wifi']);
});

test('the contract shows the unit fee and the monthly total for the room', () => {
    const shown = applyContractPrices(contract({ occupants: 3 }));
    assert.equal(shown.service_price, 100000);
    assert.equal(shown.occupants, 3);
    assert.equal(shown.service_total, 300000);

    assert.equal(applyContractPrices(contract({ service_commitments: {} })).service_total, null);
    assert.equal(headcount('2'), 2);
});
