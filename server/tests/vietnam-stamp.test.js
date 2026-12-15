const test = require('node:test');
const assert = require('node:assert/strict');
const { vietnamStamp, vietnamToday } = require('../src/utils/vietnamTime');

// VNPay wants Vietnam wall-clock time whatever the server's own zone is (Railway runs UTC).
test('vietnamStamp reads an instant as Vietnam time (UTC+7)', () => {
    assert.equal(vietnamStamp(new Date('2026-12-15T20:46:38Z')), '20261216034638');
});

test('vietnamStamp keeps midnight as 00, not 24', () => {
    assert.equal(vietnamStamp(new Date('2026-12-15T17:00:00Z')), '20261216000000');
});

test('vietnamStamp rolls the year over at the right moment', () => {
    assert.equal(vietnamStamp(new Date('2026-12-31T17:30:00Z')), '20270101003000');
});

test('vietnamToday is the Vietnam calendar date between 00:00 and 07:00', () => {
    assert.equal(vietnamToday(new Date('2026-12-15T20:46:38Z')), '2026-12-16');
});
