import test from 'node:test';
import assert from 'node:assert/strict';

import { registrationError } from '../src/lib/validation.js';

const good = { fullName: 'An', email: 'an@example.com', phoneNumber: '0912345678', password: '12345678', otp: '123456' };

test('a complete registration passes', () => {
    assert.equal(registrationError(good), '');
});

test('registration follows the website rules', () => {
    assert.match(registrationError({ ...good, fullName: ' ' }), /họ tên/);
    assert.match(registrationError({ ...good, email: 'an' }), /Email/);
    assert.match(registrationError({ ...good, phoneNumber: '12345' }), /Số điện thoại/);
    assert.match(registrationError({ ...good, password: '1234567' }), /8 ký tự/);
    assert.match(registrationError({ ...good, otp: '' }), /mã xác thực/);
});
