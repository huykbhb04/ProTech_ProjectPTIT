const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const databasePath = require.resolve('../config/database');
const originalDatabase = require.cache[databasePath];
const calls = [];
let responses = [];
const answer = async (sql, args) => {
    calls.push({ sql, args });
    assert.ok(responses.length, 'Unexpected database query');
    return [responses.shift()];
};
const fakeDatabase = { execute: answer, query: answer };
require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: fakeDatabase };
const controller = require('../controllers/roommateController');
const roommateAccess = require('../middleware/roommateAccess');
const Chat = require('../models/chatModel');
after(() => { if (originalDatabase) require.cache[databasePath] = originalDatabase; else delete require.cache[databasePath]; });
beforeEach(() => { calls.length = 0; responses = []; });
const vector = { schema_version: 2, gender: 'male', smoking: 'allowed_none', pets: 'allowed_none', cleanliness: 2, shared_meals: 2, sleep_start: '23:00', sleep_end: '01:00', wake_start: '06:00', wake_end: '08:00', area: { lat: 21, lng: 105.8, label: 'Hà Nội' }, radius_meters: 3000, move_in: '2026-12-01', lease_months: 6 };
const row = status => ({ user_id: 7, profile_id: 5, status, budget_min: '2000000', budget_max: '3000000', lifestyle_vector: JSON.stringify(vector) });
const req = body => ({ user: { user_id: 7 }, body });
const res = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
test('invalid status is rejected before accessing the database', async () => {
    const response = res(); await controller.updateStatus(req({ status: 'deleted' }), response);
    assert.equal(response.statusCode, 400); assert.equal(calls.length, 0);
});
test('no profile cannot be activated or implicitly created', async () => {
    responses = [[]]; const response = res(); await controller.updateStatus(req({ status: 'active' }), response);
    assert.equal(response.statusCode, 404); assert.equal(calls.length, 1);
});
test('all three states are persisted only for the authenticated user', async () => {
    for (const status of ['active', 'hidden', 'matched']) {
        calls.length = 0; responses = [[row('active')], { affectedRows: 1 }];
        const response = res(); await controller.updateStatus(req({ status, user_id: 999 }), response);
        assert.equal(response.statusCode, 200); assert.equal(response.body.status, status);
        assert.equal(calls[1].sql, 'UPDATE roommate_profiles SET status = ? WHERE user_id = ?');
        assert.deepEqual(calls[1].args, [status, 7]);
    }
});
test('incomplete legacy profiles cannot be activated', async () => {
    responses = [[{ ...row('hidden'), lifestyle_vector: '{}' }]];
    const response = res(); await controller.updateStatus(req({ status: 'active' }), response);
    assert.equal(response.statusCode, 400); assert.equal(calls.length, 1);
});
test('inactive users cannot search until they explicitly resume', async () => {
    for (const status of ['hidden', 'matched']) {
        calls.length = 0; responses = [[row(status)]];
        const response = res(); await controller.findMatches(req({}), response);
        assert.equal(response.statusCode, 409); assert.equal(calls.length, 1);
    }
});
test('saving profile data never reactivates a hidden or matched profile', async () => {
    for (const status of ['hidden', 'matched']) {
        calls.length = 0; responses = [[row(status)], { affectedRows: 1 }];
        const response = res(); await controller.updateProfile(req({ budget_min: 2000000, budget_max: 3000000, lifestyle_vector: vector, status: 'active' }), response);
        assert.equal(response.statusCode, 200); assert.equal(response.body.status, status);
        assert.ok(!/SET status/.test(calls[1].sql));
        assert.equal(calls[1].args.at(-1), 7);
    }
});
test('new valid profiles start active', async () => {
    responses = [[], { affectedRows: 1 }]; const response = res();
    await controller.updateProfile(req({ budget_min: 2000000, budget_max: 3000000, lifestyle_vector: vector }), response);
    assert.equal(response.statusCode, 200); assert.equal(response.body.status, 'active');
    assert.ok(calls[1].sql.startsWith('INSERT'));
});
test('a guest searches among guests and tenants; only active profiles are read', async () => {
    responses = [[row('active')], [], []]; const response = res();
    await controller.findMatches({ ...req({}), roommateRole: 'guest' }, response);
    assert.equal(response.statusCode, 200); assert.deepEqual(response.body, []);
    assert.ok(calls[1].sql.includes("p.status = 'active'"));
    assert.deepEqual(calls[1].args, [7, ['guest', 'tenant']]);
});
test('a tenant only searches among guests', async () => {
    responses = [[row('active')], [], []]; const response = res();
    await controller.findMatches({ ...req({}), roommateRole: 'tenant' }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(calls[1].args, [7, ['guest']]);
});
test('results never include account secrets or the raw lifestyle vector', async () => {
    responses = [[row('active')], [{ ...row('active'), user_id: 8, role: 'guest', full_name: 'Demo', phone_number: '0901234567', email: 'demo@example.com', password_hash: 'secret' }], []];
    const response = res(); await controller.findMatches({ ...req({}), roommateRole: 'guest' }, response);
    assert.equal(response.statusCode, 200); assert.equal(response.body.length, 1);
    assert.equal(response.body[0].match_score, 100);
    for (const key of ['password_hash', 'email', 'phone_number', 'lifestyle_vector']) assert.ok(!Object.hasOwn(response.body[0], key), key);
    assert.equal(response.body[0].room, null);
});
test('a tenant with a free place is offered to guests with the room they have; a full room is not', async () => {
    const tenantRow = id => ({ ...row('active'), user_id: id, role: 'tenant', full_name: `Tenant ${id}` });
    const room = { tenant_id: 8, building_name: 'Tòa A', room_number: '203', occupants: 2, max_occupants: 3, open_slots: 1 };
    responses = [[row('active')], [tenantRow(8), tenantRow(9)], [room], []];
    const response = res(); await controller.findMatches({ ...req({}), roommateRole: 'guest' }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.map(item => item.user_id), [8]);
    assert.deepEqual(response.body[0].room, { building_name: 'Tòa A', room_number: '203', open_slots: 1, max_occupants: 3, occupants: 2 });
});
test('results are sorted by descending score with stable user-id tie ordering', async () => {
    const candidate = (id, overrides = {}) => ({ ...row('active'), user_id: id, role: 'guest', ...overrides });
    responses = [[row('active')], [
        candidate(11, { budget_max: '4000000', lifestyle_vector: JSON.stringify({ ...vector, shared_meals: 3 }) }),
        candidate(9),
        candidate(10, { budget_max: '4000000' }),
        candidate(8),
    ], []];
    const response = res();
    await controller.findMatches({ ...req({}), roommateRole: 'guest' }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.map(item => item.user_id), [8, 9, 10, 11]);
    assert.deepEqual(response.body.map(item => item.match_score), [100, 100, 87.5, 83.75]);
});
test('API excludes candidates without shared location or budget', async () => {
    responses = [[row('active')], [
        { ...row('active'), user_id: 8, role: 'guest', lifestyle_vector: JSON.stringify({ ...vector, area: { lat: 22, lng: 105.8, label: 'Xa' } }) },
        { ...row('active'), user_id: 9, role: 'guest', budget_min: '4000000', budget_max: '5000000' },
        { ...row('active'), user_id: 10, role: 'guest', budget_min: '2500000', budget_max: '3500000' },
    ], []];
    const response = res(); await controller.findMatches({ ...req({}), roommateRole: 'guest' }, response);
    assert.deepEqual(response.body.map(item => item.user_id), [10]);
});

const today = '2026-12-16';
const roomRow = (occupants, max) => ({ contract_id: 20, room_id: 3, occupants, max_occupants: max, room_number: '508', building_name: 'Tòa A', end_date: '2027-03-15' });
const access = async (role, rooms, options) => {
    calls.length = 0; responses = [[{ role }], ...(rooms ? [rooms] : [])];
    const response = res(); const request = { user: { user_id: 7 } }; let passed = false;
    await roommateAccess(options)(request, response, () => { passed = true; });
    return { response, request, passed };
};
test('roommate access: a guest is always allowed, no room lookup needed', async () => {
    const { passed, request } = await access('guest');
    assert.ok(passed); assert.equal(request.roommateRole, 'guest'); assert.equal(request.roommateVacancy, null); assert.equal(calls.length, 1);
});
test('roommate access: a tenant needs a free place in the room they live in', async () => {
    const free = await access('tenant', [roomRow(2, 3)]);
    assert.ok(free.passed); assert.equal(free.request.roommateVacancy.open_slots, 1);
    assert.deepEqual(calls[1].args.slice(0, 1), [7]);

    const full = await access('tenant', [roomRow(3, 3)]);
    assert.equal(full.passed, false); assert.equal(full.response.statusCode, 403); assert.equal(full.response.body.code, 'no_vacancy');
    assert.match(full.response.body.message, /3\/3/);

    const unset = await access('tenant', [roomRow(1, null)]);
    assert.equal(unset.response.statusCode, 403); assert.match(unset.response.body.message, /chưa quy định/);

    const none = await access('tenant', []);
    assert.equal(none.response.statusCode, 403); assert.match(none.response.body.message, /chưa có hợp đồng/);
});
test('roommate access: the profile page can still open for a tenant whose room is full', async () => {
    const { passed, request } = await access('tenant', [roomRow(3, 3)], { allowFullRoom: true });
    assert.ok(passed); assert.equal(request.roommateVacancy, null); assert.match(request.roommateVacancyReason, /3\/3/);
});
test('roommate access: landlords and admins are denied, from the database role not the token', async () => {
    for (const role of ['landlord', 'admin']) {
        const { passed, response } = await access(role);
        assert.equal(passed, false); assert.equal(response.statusCode, 403);
    }
});
test('roommate access denies missing sessions and deleted accounts', async () => {
    const anonymous = res(); let passed = false;
    await roommateAccess()({}, anonymous, () => { passed = true; });
    assert.equal(anonymous.statusCode, 401); assert.equal(calls.length, 0);
    responses = [[]]; const deleted = res();
    await roommateAccess()(req({}), deleted, () => { passed = true; });
    assert.equal(deleted.statusCode, 403); assert.equal(passed, false);
});

test('direct messages: guest with guest, guest with a tenant who has room; never two tenants', async () => {
    const pair = async (rows, rooms) => { calls.length = 0; responses = [rows, ...(rooms ? [rooms] : [])]; return Chat.areRoommateCandidates([7, 8]); };
    assert.equal(await pair([{ user_id: 7, role: 'guest' }, { user_id: 8, role: 'guest' }]), true);
    assert.equal(await pair([{ user_id: 7, role: 'tenant' }, { user_id: 8, role: 'tenant' }]), false);
    assert.equal(await pair([{ user_id: 7, role: 'guest' }]), false);
    assert.equal(await pair([{ user_id: 7, role: 'guest' }, { user_id: 8, role: 'tenant' }], [{ tenant_id: 8, ...roomRow(2, 3) }]), true);
    assert.equal(await pair([{ user_id: 7, role: 'guest' }, { user_id: 8, role: 'tenant' }], [{ tenant_id: 8, ...roomRow(3, 3) }]), false);
});
