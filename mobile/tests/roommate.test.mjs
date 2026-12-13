import test from 'node:test';
import assert from 'node:assert/strict';

import { DISTRICTS, emptyForm, formFromProfile, profileError, profilePayload } from '../src/lib/roommate.js';

const filled = {
    ...emptyForm(),
    gender: 'male', smoking: 'not_allowed', pets: 'no_preference',
    district: 'Cầu Giấy', budgetMin: '2', budgetMax: '3.5', moveIn: '01/01/2027',
};

test('a complete form passes and is sent the way the server stores it', () => {
    assert.equal(profileError(filled), '');
    const body = profilePayload(filled);
    assert.equal(body.budget_min, 2000000);
    assert.equal(body.budget_max, 3500000);
    assert.equal(body.lifestyle_vector.schema_version, 2);
    assert.equal(body.lifestyle_vector.move_in, '2027-01-01');
    assert.deepEqual(body.lifestyle_vector.area, { ...DISTRICTS['Cầu Giấy'], label: 'Cầu Giấy' });
});

test('missing answers are named before anything is sent', () => {
    assert.match(profileError({ ...filled, gender: '' }), /giới tính/);
    assert.match(profileError({ ...filled, smoking: '' }), /hút thuốc/);
    assert.match(profileError({ ...filled, district: '' }), /khu vực/);
    assert.match(profileError({ ...filled, budgetMax: '2' }), /Ngân sách/);
    assert.match(profileError({ ...filled, moveIn: '1-1-2027' }), /Ngày chuyển vào/);
});

test('a saved profile fills the form and keeps a place chosen on the website', () => {
    const area = { lat: 21.01, lng: 105.8, label: 'Đại học PTIT' };
    const form = formFromProfile({
        budget_min: '2000000.00', budget_max: '3000000.00',
        lifestyle_vector: JSON.stringify({ schema_version: 2, gender: 'female', smoking: 'not_allowed', pets: 'not_allowed', area, move_in: '2027-02-05' }),
    });

    assert.equal(form.budgetMin, '2');
    assert.equal(form.moveIn, '05/02/2027');
    assert.equal(form.district, 'Đại học PTIT');
    assert.deepEqual(profilePayload(form).lifestyle_vector.area, area);
});
