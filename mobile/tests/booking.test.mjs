import test from 'node:test';
import assert from 'node:assert/strict';

import {
    bookingStatus, canCancel, canMakeContract, formatDate, formatMoney, roomFeatures, upcomingDays, openSlots,
} from '../src/lib/booking.js';

test('booking days start today and use local calendar dates', () => {
    const days = upcomingDays(new Date(2026, 11, 30, 23, 30), 3);
    assert.deepEqual(days.map(day => day.value), ['2026-12-30', '2026-12-31', '2027-01-01']);
    assert.equal(days[0].label, 'T4 30/12');
});

test('times less than an hour away cannot be picked', () => {
    const now = new Date(2026, 11, 13, 17, 45);
    assert.deepEqual(openSlots('2026-12-13', now), ['19:00', '19:30', '20:00']);
    assert.equal(openSlots('2026-12-14', now)[0], '08:00');
});

test('booking states decide which actions are offered', () => {
    assert.equal(bookingStatus('pending').label, 'Chờ xác nhận');
    assert.equal(bookingStatus('something-new').label, 'something-new');
    assert.equal(canCancel('pending'), true);
    assert.equal(canCancel('confirmed'), true);
    assert.equal(canCancel('completed'), false);
    assert.equal(canMakeContract('completed'), true);
    assert.equal(canMakeContract('confirmed'), false);
});

test('dates and money are written the Vietnamese way', () => {
    assert.equal(formatDate('2026-12-13 03:06:20'), '13/12/2026');
    assert.equal(formatDate(null), '');
    assert.equal(formatMoney('3500.00'), '3.500đ');
    assert.equal(formatMoney(null), '—');
});

test('only the features a room actually has are listed', () => {
    assert.deepEqual(
        roomFeatures({ has_ac: 1, has_wifi: 0, has_parking: '1', allow_pets: 1 }),
        ['Điều hòa', 'Chỗ để xe', 'Cho nuôi thú cưng'],
    );
});
