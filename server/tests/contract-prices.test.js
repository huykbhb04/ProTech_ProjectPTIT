// The room's price is the one price: the listing shows it, the contract keeps it.
// run: node --test server/tests/contract-prices.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const { roomPrices, listingPrices, priceOf, keepPrices, withContractPrices, applyContractPrices } = require('../src/utils/contractPrices');

const room = { electricity_price: '3800.00', water_price: '18000.00', service_price: '120000.00' };
const saved = { electricity: { price: 3800 }, water: { price: 18000 }, service: { price: 120000 } };

test('a new contract copies the prices the room has', () => {
    assert.deepEqual(roomPrices(room), saved);
    assert.deepEqual(roomPrices({ electricity_price: '0.00', water_price: null, service_price: '50000' }), { service: { price: 50000 } });
    assert.deepEqual(roomPrices(undefined), {});
});

test('a listing takes the room price, and keeps its own only where the room has no meter price', () => {
    assert.deepEqual(listingPrices(room), { electricity_price: 3800, water_price: 18000, service_price: 120000 });
    // A service fee of 0 means free, so it is copied; a meter price of 0 means not set.
    assert.deepEqual(listingPrices({ electricity_price: '0.00', water_price: '0.00', service_price: '0.00' }), { service_price: 0 });
    assert.deepEqual(listingPrices(undefined), {});
});

test('the price is read from the contract, stored as text or as an object', () => {
    assert.equal(priceOf(JSON.stringify(saved), 'water'), 18000);
    assert.equal(priceOf(saved, 'electricity'), 3800);
    assert.equal(priceOf(null, 'water'), null);
    assert.equal(priceOf('not json', 'water'), null);
});

test('saving the handover form does not drop the prices', () => {
    assert.deepEqual(keepPrices(JSON.stringify(saved), { cleaning_frequency: 'x' }), { cleaning_frequency: 'x', ...saved });
    assert.deepEqual(keepPrices(null, { cleaning_frequency: 'x' }), { cleaning_frequency: 'x' });
});

test('the contract price replaces the landlord price list for that utility', () => {
    const configs = [
        { config_id: 1, type: 'electricity', price: 4000, from_index: 0, to_index: 50 },
        { config_id: 2, type: 'electricity', price: 4500, from_index: 50, to_index: null },
        { config_id: 3, type: 'water', price: 25000, from_index: 0, to_index: null },
    ];

    const list = withContractPrices(configs, { electricity: { price: 3800 } });

    assert.deepEqual(list.map(row => [row.type, row.price]), [['electricity', 3800], ['water', 25000]]);
    assert.deepEqual(withContractPrices(configs, null), configs);
});

test('a contract row shows its own prices before the landlord configuration', () => {
    assert.deepEqual(
        applyContractPrices({ service_commitments: JSON.stringify(saved), electricity_price: '4000', water_price: '25000' }),
        { service_commitments: JSON.stringify(saved), electricity_price: 3800, water_price: 18000, service_price: 120000, occupants: 1, service_total: 120000 },
    );
    assert.deepEqual(
        applyContractPrices({ service_commitments: null, electricity_price: '4000', water_price: null }),
        { service_commitments: null, electricity_price: '4000', water_price: null, service_price: null, occupants: 1, service_total: null },
    );
    assert.equal(applyContractPrices(undefined), undefined);
});
