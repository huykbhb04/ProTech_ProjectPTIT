import test from 'node:test';
import assert from 'node:assert/strict';

import { billLines, billStatus, includedServices, isPayable, localDate, summarizeBills } from '../src/lib/tenant.js';

const bill = (bill_id, status, total_amount) => ({ bill_id, status, total_amount });

test('only confirmed and overdue bills can be paid', () => {
    assert.deepEqual(['pending', 'confirmed', 'overdue', 'pending_approval', 'paid', 'cancelled'].filter(isPayable), ['confirmed', 'overdue']);
    assert.equal(billStatus('confirmed').label, 'Chưa thanh toán');
    assert.equal(billStatus('something-new').label, 'something-new');
});

test('the summary counts what is still owed and adds up what can be paid now', () => {
    // MySQL sends decimals as text.
    const summary = summarizeBills([
        bill(1, 'confirmed', '3200000.00'), bill(2, 'overdue', '100000.00'), bill(3, 'pending_approval', '50000.00'),
        bill(4, 'paid', '999.00'), bill(5, 'cancelled', '999.00'),
    ]);

    assert.deepEqual(summary, { unpaid: 3, payableIds: [1, 2], payableTotal: 3300000 });
});

test('a bill is listed line by line with the meter readings', () => {
    const lines = billLines({
        room_number: '101', rent_price: 3000000,
        old_electric: 100, electric_reading: 110, electricity_consumption: '10.00', electric_cost: 38000,
        old_water: null, water_reading: null, water_cost: 0,
        service_items: [{ name: 'Phí dịch vụ', amount: 120000 }],
    });

    assert.deepEqual(lines, [
        { name: 'Tiền phòng', detail: 'Phòng 101', amount: 3000000 },
        { name: 'Tiền điện', detail: 'Số cũ 100 → số mới 110 · 10 kWh × 3.800đ', amount: 38000 },
        { name: 'Tiền nước', detail: 'Không có chỉ số', amount: 0 },
        { name: 'Phí dịch vụ', detail: 'Phí dịch vụ hằng tháng', amount: 120000 },
    ]);
});

test('server dates are shown on the day they mean in Vietnam', () => {
    process.env.TZ = 'Asia/Ho_Chi_Minh';
    // A DATE column arrives as midnight in the server's zone.
    assert.equal(localDate('2026-12-13T17:00:00.000Z'), '14/12/2026');
    assert.equal(localDate('2026-12-14T00:00:00.000Z'), '14/12/2026');
    assert.equal(localDate('2026-12-14'), '14/12/2026');
    assert.equal(localDate(null), '—');
});

test('the services a contract includes are read from text or a list', () => {
    const services = [{ name: 'Wifi', price: 100000, included: true }, { name: 'Rác', price: 50000, included: false }];

    assert.deepEqual(includedServices(JSON.stringify(services)).map(item => item.name), ['Wifi']);
    assert.deepEqual(includedServices(services).map(item => item.name), ['Wifi']);
    // Older contracts stored {name: price}; nothing there is marked as included.
    assert.deepEqual(includedServices('{"Wifi":100000}'), []);
    assert.deepEqual(includedServices(null), []);
});
