const test = require('node:test');
const db = require('../src/config/database');
const assert = require('node:assert/strict');
const { normalizeResidents, diffResidents, summarizeChanges, limitsOf } = require('../src/models/residentModel');

const limits = { max_occupants: 3, max_vehicles: 2, allow_electric_vehicle: true };
const none = { members: [], vehicles: [] };

test('limitsOf falls back to the signed headcount and treats unset vehicle rules as open', () => {
    assert.deepEqual(limitsOf({ max_occupants: null, occupants: 2, max_vehicles: null, allow_electric_vehicle: null }),
        { max_occupants: 2, max_vehicles: null, allow_electric_vehicle: true });
    assert.equal(limitsOf({ max_occupants: 4, occupants: 1, max_vehicles: 2, allow_electric_vehicle: 0 }).allow_electric_vehicle, false);
});

test('members: the representative counts toward the room limit', () => {
    const two = [{ full_name: 'An' }, { full_name: 'Bình' }];
    assert.equal(normalizeResidents({ members: two }, limits, none).members.length, 2);
    assert.throws(() => normalizeResidents({ members: [...two, { full_name: 'Chi' }] }, limits, none), /tối đa 3 người/);
});

test('members: validates name, phone and id number', () => {
    assert.throws(() => normalizeResidents({ members: [{ full_name: ' ' }] }, limits, none), /họ tên/);
    assert.throws(() => normalizeResidents({ members: [{ full_name: 'An', phone_number: '12ab' }] }, limits, none), /điện thoại/);
    assert.throws(() => normalizeResidents({ members: [{ full_name: 'An', id_number: '123' }] }, limits, none), /CCCD/);
    const [m] = normalizeResidents({ members: [{ full_name: '  Nguyễn   An ', phone_number: '0912 345 678', id_number: '012345678901' }] }, limits, none).members;
    assert.equal(m.full_name, 'Nguyễn An');
    assert.equal(m.phone_number, '0912345678');
});

test('members: cannot edit a member that belongs to another contract', () => {
    assert.throws(() => normalizeResidents({ members: [{ member_id: 9, full_name: 'An' }] }, limits, none), /không thuộc hợp đồng/);
});

test('vehicles: motorbike, car and electric need a plate; bicycle does not', () => {
    for (const type of ['motorbike', 'car', 'electric_motorbike']) {
        assert.throws(() => normalizeResidents({ vehicles: [{ vehicle_type: type }] }, limits, none), /biển kiểm soát/);
    }
    const [bike] = normalizeResidents({ vehicles: [{ vehicle_type: 'bicycle', license_plate: 'ABC' }] }, limits, none).vehicles;
    assert.equal(bike.license_plate, null);
    const [moto] = normalizeResidents({ vehicles: [{ vehicle_type: 'motorbike', license_plate: ' 29a1-123.45 ' }] }, limits, none).vehicles;
    assert.equal(moto.license_plate, '29A1-123.45');
});

test('vehicles: rejects duplicates, unknown types and going over the limit', () => {
    assert.throws(() => normalizeResidents({ vehicles: [
        { vehicle_type: 'motorbike', license_plate: '29A1-123.45' }, { vehicle_type: 'car', license_plate: '29a1-123.45' },
    ] }, limits, none), /trùng/);
    assert.throws(() => normalizeResidents({ vehicles: [{ vehicle_type: 'boat', license_plate: 'X' }] }, limits, none), /loại xe/);
    assert.throws(() => normalizeResidents({ vehicles: [
        { vehicle_type: 'bicycle' }, { vehicle_type: 'bicycle' }, { vehicle_type: 'bicycle' },
    ] }, limits, none), /tối đa 2 phương tiện/);
});

test('vehicles: electric bikes are refused when the room bans them, unless already registered', () => {
    const banned = { ...limits, allow_electric_vehicle: false };
    assert.throws(() => normalizeResidents({ vehicles: [{ vehicle_type: 'electric_motorbike', license_plate: '29MĐ1-123' }] }, banned, none), /không cho để xe máy điện/);
    const existing = { members: [], vehicles: [{ vehicle_id: 5, vehicle_type: 'electric_motorbike', license_plate: '29MĐ1-123.45' }] };
    assert.equal(normalizeResidents({ vehicles: [{ vehicle_id: 5, vehicle_type: 'electric_motorbike', license_plate: '29MĐ1-123.45' }] }, banned, existing).vehicles.length, 1);
});

test('diff reports adds, edits and removals, and summary words them', () => {
    const existing = {
        members: [{ member_id: 1, full_name: 'An', phone_number: null, id_number: null, relationship: null }, { member_id: 2, full_name: 'Bình', phone_number: null, id_number: null, relationship: 'Bạn' }],
        vehicles: [{ vehicle_id: 7, vehicle_type: 'motorbike', license_plate: '29A1-111.11' }],
    };
    const next = normalizeResidents({
        members: [{ member_id: 1, full_name: 'An Nguyễn' }, { full_name: 'Chi' }],
        vehicles: [{ vehicle_id: 7, vehicle_type: 'motorbike', license_plate: '29A1-111.11' }, { vehicle_type: 'bicycle' }],
    }, { ...limits, max_occupants: 4 }, existing);
    const changes = diffResidents(existing, next);
    assert.deepEqual(changes.map(c => `${c.action}:${c.entity}`).sort(), ['add:member', 'add:vehicle', 'remove:member', 'update:member']);
    assert.equal(summarizeChanges(changes), 'thêm 1 thành viên, thêm 1 phương tiện, sửa 1 thành viên, xóa 1 thành viên');
    assert.deepEqual(diffResidents(existing, normalizeResidents({ members: existing.members, vehicles: existing.vehicles }, limits, existing)), []);
});

test.after(() => db.end());
