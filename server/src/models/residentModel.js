const db = require('../config/database');

// Thông tin khách thuê của một hợp đồng: người đại diện (người ký hợp đồng),
// các thành viên ở cùng và phương tiện. Người đại diện lấy thẳng từ hợp đồng,
// không lưu thành một dòng thành viên để không thể bị xóa hay sửa nhầm.

const VEHICLE_TYPES = {
    motorbike: { label: 'Xe máy', needsPlate: true, electric: false },
    car: { label: 'Ô tô', needsPlate: true, electric: false },
    electric_motorbike: { label: 'Xe máy điện', needsPlate: true, electric: true },
    bicycle: { label: 'Xe đạp', needsPlate: false, electric: false },
};

const text = value => String(value ?? '').trim().replace(/\s+/g, ' ');
const optional = value => text(value) || null;
const plateOf = value => text(value).toUpperCase();

class ValidationError extends Error {
    constructor(message) { super(message); this.status = 400; }
}

const limitsOf = contract => {
    const maxOccupants = Number(contract.max_occupants) > 0 ? Number(contract.max_occupants) : Math.max(Number(contract.occupants) || 1, 1);
    const maxVehicles = contract.max_vehicles === null || contract.max_vehicles === undefined ? null : Number(contract.max_vehicles);
    // NULL = chủ trọ chưa quy định, coi như cho phép.
    const allowElectric = contract.allow_electric_vehicle === null || contract.allow_electric_vehicle === undefined
        ? true : Boolean(Number(contract.allow_electric_vehicle));
    return { max_occupants: maxOccupants, max_vehicles: maxVehicles, allow_electric_vehicle: allowElectric };
};

// Kiểm tra dữ liệu người thuê gửi lên. Hàm thuần để test được, không đụng DB.
// `existing` là dữ liệu đang lưu: xe điện đã có từ trước vẫn được giữ nếu chủ trọ sau đó tắt "cho để xe điện".
function normalizeResidents(payload, limits, existing = { members: [], vehicles: [] }) {
    const rawMembers = Array.isArray(payload?.members) ? payload.members : [];
    const rawVehicles = Array.isArray(payload?.vehicles) ? payload.vehicles : [];

    if (rawMembers.length + 1 > limits.max_occupants) {
        throw new ValidationError(`Phòng cho tối đa ${limits.max_occupants} người ở (gồm cả người đại diện), bạn chỉ thêm được ${limits.max_occupants - 1} thành viên.`);
    }
    const members = rawMembers.map((item, index) => {
        const fullName = text(item?.full_name);
        if (fullName.length < 2 || fullName.length > 120) throw new ValidationError(`Thành viên ${index + 1}: vui lòng nhập họ tên (2-120 ký tự).`);
        const phone = optional(item?.phone_number)?.replace(/[\s.-]/g, '') ?? null;
        if (phone && !/^\+?\d{8,15}$/.test(phone)) throw new ValidationError(`Thành viên ${fullName}: số điện thoại không hợp lệ.`);
        const idNumber = optional(item?.id_number)?.replace(/\s/g, '') ?? null;
        if (idNumber && !/^\d{9,12}$/.test(idNumber)) throw new ValidationError(`Thành viên ${fullName}: số CCCD/CMND phải gồm 9-12 chữ số.`);
        const relationship = optional(item?.relationship);
        if (relationship && relationship.length > 60) throw new ValidationError(`Thành viên ${fullName}: quan hệ quá dài.`);
        const memberId = item?.member_id === undefined || item?.member_id === null || item?.member_id === '' ? null : Number(item.member_id);
        if (memberId !== null && !existing.members.some(m => Number(m.member_id) === memberId)) {
            throw new ValidationError(`Thành viên ${fullName} không thuộc hợp đồng này.`);
        }
        return { member_id: memberId, full_name: fullName, phone_number: phone, id_number: idNumber, relationship };
    });

    if (limits.max_vehicles !== null && rawVehicles.length > limits.max_vehicles) {
        throw new ValidationError(`Phòng chỉ cho để tối đa ${limits.max_vehicles} phương tiện.`);
    }
    const existingElectric = new Set(existing.vehicles.filter(v => v.vehicle_type === 'electric_motorbike').map(v => Number(v.vehicle_id)));
    const plates = new Set();
    const vehicles = rawVehicles.map((item, index) => {
        const type = VEHICLE_TYPES[item?.vehicle_type] ? item.vehicle_type : null;
        if (!type) throw new ValidationError(`Phương tiện ${index + 1}: vui lòng chọn loại xe.`);
        const vehicleId = item?.vehicle_id === undefined || item?.vehicle_id === null || item?.vehicle_id === '' ? null : Number(item.vehicle_id);
        if (vehicleId !== null && !existing.vehicles.some(v => Number(v.vehicle_id) === vehicleId)) {
            throw new ValidationError(`Phương tiện ${index + 1} không thuộc hợp đồng này.`);
        }
        if (VEHICLE_TYPES[type].electric && !limits.allow_electric_vehicle && !(vehicleId && existingElectric.has(vehicleId))) {
            throw new ValidationError('Phòng này không cho để xe máy điện.');
        }
        let plate = null;
        if (VEHICLE_TYPES[type].needsPlate) {
            plate = plateOf(item?.license_plate);
            if (!plate) throw new ValidationError(`${VEHICLE_TYPES[type].label} (phương tiện ${index + 1}): vui lòng nhập biển kiểm soát.`);
            if (!/^[0-9A-ZĐ][0-9A-ZĐ .\-]{3,14}$/.test(plate)) throw new ValidationError(`Biển kiểm soát "${plate}" không hợp lệ.`);
            if (plates.has(plate)) throw new ValidationError(`Biển kiểm soát ${plate} bị nhập trùng.`);
            plates.add(plate);
        }
        return { vehicle_id: vehicleId, vehicle_type: type, license_plate: plate };
    });

    return { members, vehicles };
}

const describeMember = m => [m.full_name, m.relationship].filter(Boolean).join(' - ');
const describeVehicle = v => [VEHICLE_TYPES[v.vehicle_type].label, v.license_plate].filter(Boolean).join(' ');
const sameMember = (a, b) => a.full_name === b.full_name && (a.phone_number || null) === (b.phone_number || null)
    && (a.id_number || null) === (b.id_number || null) && (a.relationship || null) === (b.relationship || null);
const sameVehicle = (a, b) => a.vehicle_type === b.vehicle_type && (a.license_plate || null) === (b.license_plate || null);

// So dữ liệu mới với dữ liệu đang lưu, trả về danh sách thay đổi để lưu và để báo cho chủ trọ.
function diffResidents(existing, next) {
    const changes = [];
    const memberById = new Map(existing.members.map(m => [Number(m.member_id), m]));
    const vehicleById = new Map(existing.vehicles.map(v => [Number(v.vehicle_id), v]));
    const keptMembers = new Set(next.members.filter(m => m.member_id).map(m => m.member_id));
    const keptVehicles = new Set(next.vehicles.filter(v => v.vehicle_id).map(v => v.vehicle_id));

    for (const m of next.members) {
        if (!m.member_id) changes.push({ action: 'add', entity: 'member', label: describeMember(m), detail: m });
        else if (!sameMember(memberById.get(m.member_id), m)) {
            changes.push({ action: 'update', entity: 'member', label: describeMember(m), before: describeMember(memberById.get(m.member_id)), detail: m });
        }
    }
    for (const m of existing.members) {
        if (!keptMembers.has(Number(m.member_id))) changes.push({ action: 'remove', entity: 'member', label: describeMember(m) });
    }
    for (const v of next.vehicles) {
        if (!v.vehicle_id) changes.push({ action: 'add', entity: 'vehicle', label: describeVehicle(v), detail: v });
        else if (!sameVehicle(vehicleById.get(v.vehicle_id), v)) {
            changes.push({ action: 'update', entity: 'vehicle', label: describeVehicle(v), before: describeVehicle(vehicleById.get(v.vehicle_id)), detail: v });
        }
    }
    for (const v of existing.vehicles) {
        if (!keptVehicles.has(Number(v.vehicle_id))) changes.push({ action: 'remove', entity: 'vehicle', label: describeVehicle(v) });
    }
    return changes;
}

const ACTION_WORDS = { add: 'thêm', update: 'sửa', remove: 'xóa' };

// Một câu tóm tắt cho thông báo, ví dụ "thêm 1 thành viên, xóa 1 phương tiện".
function summarizeChanges(changes) {
    const parts = [];
    for (const action of ['add', 'update', 'remove']) {
        for (const [entity, noun] of [['member', 'thành viên'], ['vehicle', 'phương tiện']]) {
            const count = changes.filter(c => c.action === action && c.entity === entity).length;
            if (count) parts.push(`${ACTION_WORDS[action]} ${count} ${noun}`);
        }
    }
    return parts.join(', ');
}

class Resident {
    // Hợp đồng kèm giới hạn của phòng, dùng cho cả người thuê và chủ trọ.
    static async getContract(contractId, conn = db) {
        const [rows] = await conn.execute(
            `SELECT c.contract_id, c.tenant_id, c.status, c.occupants, c.start_date, c.end_date,
                    c.tenant_full_name, c.tenant_id_number,
                    u.full_name AS user_full_name, u.phone_number AS tenant_phone,
                    r.room_number, r.max_occupants, r.max_vehicles, r.allow_electric_vehicle,
                    b.name AS building_name, b.landlord_id
             FROM contracts c
             JOIN rooms r ON r.room_id = c.room_id
             JOIN buildings b ON b.building_id = r.building_id
             JOIN users u ON u.user_id = c.tenant_id
             WHERE c.contract_id = ?`,
            [contractId]
        );
        return rows[0] || null;
    }

    static async list(contractId, conn = db) {
        const [members] = await conn.execute(
            'SELECT member_id, full_name, phone_number, id_number, relationship FROM contract_members WHERE contract_id = ? ORDER BY member_id',
            [contractId]
        );
        const [vehicles] = await conn.execute(
            'SELECT vehicle_id, vehicle_type, license_plate FROM contract_vehicles WHERE contract_id = ? ORDER BY vehicle_id',
            [contractId]
        );
        return { members, vehicles };
    }

    static representativeOf(contract) {
        return {
            full_name: contract.tenant_full_name || contract.user_full_name,
            phone_number: contract.tenant_phone || null,
            id_number: contract.tenant_id_number || null,
        };
    }

    static async get(contractId) {
        const contract = await Resident.getContract(contractId);
        if (!contract) return null;
        const { members, vehicles } = await Resident.list(contractId);
        return {
            contract: {
                contract_id: contract.contract_id, status: contract.status, occupants: contract.occupants,
                room_number: contract.room_number, building_name: contract.building_name,
                start_date: contract.start_date, end_date: contract.end_date,
            },
            representative: Resident.representativeOf(contract),
            members, vehicles,
            limits: limitsOf(contract),
            landlord_id: contract.landlord_id,
            tenant_id: contract.tenant_id,
        };
    }

    // Lưu toàn bộ danh sách thành viên/phương tiện trong một giao dịch.
    // Trả về { changes, snapshot } để controller gửi thông báo cho chủ trọ.
    static async save(contractId, payload) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const contract = await Resident.getContract(contractId, connection);
            if (!contract) throw new ValidationError('Không tìm thấy hợp đồng.');
            const limits = limitsOf(contract);
            const existing = await Resident.list(contractId, connection);
            const next = normalizeResidents(payload, limits, existing);
            const changes = diffResidents(existing, next);

            if (changes.length) {
                const keptMembers = next.members.filter(m => m.member_id).map(m => m.member_id);
                const keptVehicles = next.vehicles.filter(v => v.vehicle_id).map(v => v.vehicle_id);
                await connection.query(
                    `DELETE FROM contract_members WHERE contract_id = ?${keptMembers.length ? ' AND member_id NOT IN (?)' : ''}`,
                    keptMembers.length ? [contractId, keptMembers] : [contractId]
                );
                await connection.query(
                    `DELETE FROM contract_vehicles WHERE contract_id = ?${keptVehicles.length ? ' AND vehicle_id NOT IN (?)' : ''}`,
                    keptVehicles.length ? [contractId, keptVehicles] : [contractId]
                );
                for (const m of next.members) {
                    if (m.member_id) {
                        await connection.execute(
                            'UPDATE contract_members SET full_name = ?, phone_number = ?, id_number = ?, relationship = ? WHERE member_id = ? AND contract_id = ?',
                            [m.full_name, m.phone_number, m.id_number, m.relationship, m.member_id, contractId]
                        );
                    } else {
                        await connection.execute(
                            'INSERT INTO contract_members (contract_id, full_name, phone_number, id_number, relationship) VALUES (?, ?, ?, ?, ?)',
                            [contractId, m.full_name, m.phone_number, m.id_number, m.relationship]
                        );
                    }
                }
                for (const v of next.vehicles) {
                    if (v.vehicle_id) {
                        await connection.execute(
                            'UPDATE contract_vehicles SET vehicle_type = ?, license_plate = ? WHERE vehicle_id = ? AND contract_id = ?',
                            [v.vehicle_type, v.license_plate, v.vehicle_id, contractId]
                        );
                    } else {
                        await connection.execute(
                            'INSERT INTO contract_vehicles (contract_id, vehicle_type, license_plate) VALUES (?, ?, ?)',
                            [contractId, v.vehicle_type, v.license_plate]
                        );
                    }
                }
            }

            // Phí dịch vụ tính theo đầu người: nếu số người khai nhiều hơn số đã ký thì ghi nhận thêm.
            // Chỉ tăng, không tự giảm để người thuê không thể giảm phí bằng cách xóa thành viên.
            const headcount = next.members.length + 1;
            const occupantsRaised = headcount > Number(contract.occupants || 1);
            if (occupantsRaised) {
                await connection.execute('UPDATE contracts SET occupants = ? WHERE contract_id = ?', [headcount, contractId]);
            }

            const saved = await Resident.list(contractId, connection);
            await connection.commit();
            return {
                changes, occupantsRaised, contract, limits,
                representative: Resident.representativeOf(contract),
                members: saved.members, vehicles: saved.vehicles,
                occupants: occupantsRaised ? headcount : Number(contract.occupants || 1),
            };
        } catch (error) {
            await connection.rollback().catch(() => {});
            throw error;
        } finally {
            connection.release();
        }
    }
}

module.exports = Resident;
module.exports.VEHICLE_TYPES = VEHICLE_TYPES;
module.exports.ValidationError = ValidationError;
module.exports.limitsOf = limitsOf;
module.exports.normalizeResidents = normalizeResidents;
module.exports.diffResidents = diffResidents;
module.exports.summarizeChanges = summarizeChanges;
