'use strict';

// Viewing times are Vietnam wall-clock times; the server may run in any time zone.

const test = require('node:test');
const assert = require('node:assert/strict');
const { atVietnamTime } = require('../src/utils/vietnamTime');

test('a Vietnam date and time becomes the right instant whatever the server time zone is', () => {
    assert.equal(atVietnamTime('2026-12-15', '23:10').toISOString(), '2026-12-15T16:10:00.000Z');
    assert.equal(atVietnamTime('2026-12-15', '23:10:00').toISOString(), '2026-12-15T16:10:00.000Z');
    assert.equal(atVietnamTime('2026-12-15', '00:30:00').toISOString(), '2026-12-14T17:30:00.000Z');
});

test('a viewing that already started in Vietnam is not "in the future" for a UTC server', () => {
    // 16:46 UTC is 23:46 in Vietnam, so the 23:10 viewing is over.
    const now = new Date('2026-12-15T16:46:00Z');
    assert.ok(atVietnamTime('2026-12-15', '23:10:00') < now);
    assert.ok(atVietnamTime('2026-12-15', '23:50:00') > now);
});

test('bad input gives an invalid date instead of a wrong one', () => {
    for (const [date, time] of [[undefined, '10:00'], ['2026-12-15', undefined], ['15/12/2026', '10:00'], ['2026-12-15', 'abc']]) {
        assert.ok(Number.isNaN(atVietnamTime(date, time).getTime()));
    }
});
