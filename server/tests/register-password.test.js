// A password being set, at sign-up or reset, needs at least 8 characters, whatever the client sends.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');

const src = relative => path.join(__dirname, '..', 'src', relative);
const stub = (relative, exports) => {
    const filename = require.resolve(src(relative));
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

let created = 0;
let updated = 0;
stub('models/userModel', {
    findByEmail: async email => (email === 'old@example.com' ? { user_id: 2 } : null),
    create: async () => { created += 1; return 1; },
    updatePassword: async () => { updated += 1; return true; },
    findById: async () => ({ user_id: 1, role: 'guest', full_name: 'Test', email: 'new@example.com' }),
});
stub('services/emailService', { sendEmail: async () => ({}) });

const { register, resetPassword } = require(src('controllers/authController'));

const registerWith = async password => {
    created = 0;
    global.__EMAIL_OTP_STORE__.set('new@example.com', {
        hash: crypto.createHash('sha256').update('123456').digest('hex'),
        expiresAt: Date.now() + 60000,
    });
    const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    await register({ body: { fullName: 'Test', email: 'new@example.com', password, otp: '123456' } }, res);
    return res;
};

for (const [label, password] of [['7 characters', '1234567'], ['no password', undefined], ['a number instead of text', 123456789]]) {
    test(`registration is refused with ${label}`, async () => {
        const res = await registerWith(password);
        assert.equal(res.code, 400);
        assert.match(res.body.message, /ít nhất 8 ký tự/);
        assert.equal(created, 0);
    });
}

test('registration succeeds with 8 characters', async () => {
    const res = await registerWith('12345678');
    assert.equal(res.code, 201);
    assert.equal(created, 1);
});

const resetWith = async newPassword => {
    updated = 0;
    global.__PASSWORD_RESET_OTP_STORE__.set('old@example.com', {
        hash: crypto.createHash('sha256').update('123456').digest('hex'),
        expiresAt: Date.now() + 60000,
    });
    const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    await resetPassword({ body: { email: 'old@example.com', otp: '123456', newPassword } }, res);
    return res;
};

for (const [label, password] of [['7 characters', '1234567'], ['a number instead of text', 123456789]]) {
    test(`password reset is refused with ${label}`, async () => {
        const res = await resetWith(password);
        assert.equal(res.code, 400);
        assert.match(res.body.message, /ít nhất 8 ký tự/);
        assert.equal(updated, 0);
    });
}

test('password reset succeeds with 8 characters', async () => {
    const res = await resetWith('12345678');
    assert.equal(res.code, 200);
    assert.equal(updated, 1);
});
