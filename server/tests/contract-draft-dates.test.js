// A draft made from a booking starts on today's date in Vietnam, wherever the server runs.
// run: node --test server/tests/contract-draft-dates.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const { draftDates } = require('../src/utils/contractDates');

test('just after midnight in Vietnam the draft starts today, not yesterday', () => {
    // 00:08 on 14/12 in Vietnam is still 13/12 in UTC.
    assert.deepEqual(draftDates(new Date('2026-12-13T17:08:00Z')), { start_date: '2026-12-14', end_date: '2027-12-14' });
});

test('the year turns at Vietnam midnight', () => {
    assert.deepEqual(draftDates(new Date('2026-12-31T16:59:59Z')), { start_date: '2026-12-31', end_date: '2027-12-31' });
    assert.deepEqual(draftDates(new Date('2026-12-31T17:00:00Z')), { start_date: '2027-01-01', end_date: '2028-01-01' });
});

test('a draft made on 29 February ends on the next 1 March', () => {
    assert.deepEqual(draftDates(new Date('2028-02-29T05:00:00Z')), { start_date: '2028-02-29', end_date: '2029-03-01' });
});
