// run: node --test client/src/utils/contractText.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import { contractTerms } from './contractText.js';

test('draft terms read the way they are about to be signed', () => {
    const content = JSON.stringify({
        sections: [{
            heading: 'Phòng {{room_number}}',
            body: '{{tenant_name}}, sinh {{tenant_dob}}, thuê từ {{start_date}} đến {{ end_date }}, giá {{monthly_price}} đồng, lập ngày {{contract_date}}, CCCD {{tenant_id_number}}',
        }],
    });

    const terms = contractTerms(
        { contract_content: content, room_number: '101', monthly_price: '3000000.00' },
        { info: { full_name: 'KHÁCH THỬ', dob: '2003-01-05', id_number: '' }, startDate: '2026-12-20', endDate: '2027-06-20', today: '2026-12-14' },
    );

    assert.deepEqual(terms, ['Phòng 101\nKHÁCH THỬ, sinh 05/01/2003, thuê từ 20/12/2026 đến 20/06/2027, giá 3.000.000 đồng, lập ngày 14/12/2026, CCCD ……']);
});

test('a flat list of terms is filled too, and unreadable content lists nothing', () => {
    const draft = { info: {}, startDate: '', endDate: '', today: '2026-12-14' };

    assert.deepEqual(contractTerms({ contract_content: { terms: ['Trả tiền ngày {{payment_day}}'] }, payment_day: 5 }, draft), ['Trả tiền ngày 5']);
    assert.deepEqual(contractTerms({ contract_content: '{broken' }, draft), []);
    assert.deepEqual(contractTerms(null, draft), []);
});
