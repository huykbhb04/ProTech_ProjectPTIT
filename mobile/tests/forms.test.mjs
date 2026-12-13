import test from 'node:test';
import assert from 'node:assert/strict';

import { addMonths, contractSections, parseViDate, signaturePath, toViDate, fillContract } from '../src/lib/forms.js';

test('dates are typed day/month/year and sent year-month-day', () => {
    assert.equal(parseViDate('5/1/2003'), '2003-01-05');
    assert.equal(parseViDate(' 31/12/2026 '), '2026-12-31');
    assert.equal(parseViDate('31/02/2026'), '');
    assert.equal(parseViDate('2026-12-31'), '');
    assert.equal(toViDate('2003-01-05T00:00:00.000Z'), '05/01/2003');
    assert.equal(toViDate(null), '');
});

test('a lease end does not spill into the following month', () => {
    assert.equal(addMonths('2026-12-14', 12), '2027-12-14');
    assert.equal(addMonths('2026-08-31', 6), '2027-02-28');
});

test('contract content is shown whatever shape it was stored in', () => {
    const sections = [{ heading: 'Điều 1', body: 'Nội dung' }];
    assert.deepEqual(contractSections({ sections }), sections);
    assert.deepEqual(contractSections(JSON.stringify({ terms: ['Giữ vệ sinh'] })), [{ heading: '', body: 'Giữ vệ sinh' }]);
    assert.deepEqual(contractSections({ terms: { gio_giac: 'Tự do' } }), [{ heading: 'gio giac', body: 'Tự do' }]);
    assert.deepEqual(contractSections('not json'), []);
    assert.deepEqual(contractSections(null), []);
});

test('finger points become an SVG path, and a single tap still leaves a dot', () => {
    assert.equal(signaturePath([[1, 2], [3.456, 4]]), 'M1.0 2.0 L3.5 4.0');
    assert.equal(signaturePath([[1, 2]]), 'M1.0 2.0 L1.1 2.0');
});

test('fills contract placeholders with what the tenant is about to sign', () => {
    const sections = fillContract(
        [{ heading: 'Bên thuê {{room_number}}', body: '{{tenant_name}}, từ {{start_date}} đến {{ end_date }}, giá {{monthly_price}} đồng, CCCD {{tenant_id_number}}' }],
        { room_number: '101', tenant_name: 'Khách Thử', start_date: '20/12/2026', end_date: '20/06/2027', monthly_price: '3.000.000', tenant_id_number: '' },
    );

    assert.deepEqual(sections, [{ heading: 'Bên thuê 101', body: 'Khách Thử, từ 20/12/2026 đến 20/06/2027, giá 3.000.000 đồng, CCCD ……' }]);
});
