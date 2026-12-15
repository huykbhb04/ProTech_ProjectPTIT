const db = require('../config/database');

const { priceOf, headcount } = require('../utils/contractPrices');

class Bill {
    // ==================== CRUD Operations ====================

    // Saves a complete invoice: the landlord has already entered the new meter
    // readings, so it goes to the tenant as payable ('confirmed') right away.
    static async createInvoice({ contract_id, room_id, due_date, invoice, landlordId }) {
        const { billing_month, room_rent, electricity, water, service_fees, total } = invoice;
        const query = `
            INSERT INTO bills (
                contract_id, room_id, billing_month,
                electricity_old, electricity_new, electricity_consumption, electricity_amount,
                water_old, water_new, water_consumption, water_amount,
                room_rent, service_fees, total_amount, due_date,
                status, confirmed_at, confirmed_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', NOW(), ?)
        `;

        const [result] = await db.execute(query, [
            contract_id, room_id, billing_month,
            electricity.old, electricity.new, electricity.consumption, electricity.amount,
            water.old, water.new, water.consumption, water.amount,
            room_rent, JSON.stringify(service_fees), total, due_date,
            landlordId
        ]);

        return result.insertId;
    }

    // contracts.additional_services is either { key: price } or
    // [{ name, price, included }]; bills always store { name: price }.
    static normalizeServiceFees(raw) {
        let value = raw;
        if (typeof value === 'string') {
            try {
                value = JSON.parse(value || '{}');
            } catch {
                return {};
            }
        }
        if (!value || typeof value !== 'object') return {};

        const labels = { internet: 'Internet', garbage: 'Rác' };
        const entries = Array.isArray(value)
            ? value.filter(s => s && s.included && s.name).map(s => [s.name, s.price])
            : Object.entries(value).map(([key, price]) => [labels[key] || key, price]);

        return Object.fromEntries(
            entries.map(([name, price]) => [name, Number(price) || 0]).filter(([, price]) => price > 0)
        );
    }

    static formatBillRow(row) {
        if (!row) return null;

        const fees = this.normalizeServiceFees(row.service_fees);
        const billingDate = new Date(row.billing_month);
        const month = billingDate.getMonth() + 1; // 1-indexed
        const year = billingDate.getFullYear();

        return {
            ...row,
            rent_price: parseFloat(row.room_rent || 0),
            old_electric: row.electricity_old,
            electric_reading: row.electricity_new,
            electric_cost: parseFloat(row.electricity_amount || 0),
            old_water: row.water_old,
            water_reading: row.water_new,
            water_cost: parseFloat(row.water_amount || 0),
            service_items: Object.entries(fees).map(([name, amount]) => ({ name, amount })),
            service_price: Object.values(fees).reduce((sum, val) => sum + val, 0),
            bill_code: this.formatBillCode(row.billing_month, row.bill_id),
            month,
            year
        };
    }

    static async getById(billId) {
        const query = `
            SELECT b.*, 
                   r.room_number, bld.name as building_name,
                   c.tenant_id, c.monthly_price as contract_price,
                   ut.full_name as tenant_name, ut.email as tenant_email,
                   ul.phone_number as landlord_phone, ul.full_name as landlord_name
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            JOIN users ut ON c.tenant_id = ut.user_id
            JOIN users ul ON bld.landlord_id = ul.user_id
            WHERE b.bill_id = ?
        `;
        const [rows] = await db.execute(query, [billId]);
        return this.formatBillRow(rows[0]);
    }

    static async getBillsByContract(contractId) {
        const query = `
            SELECT b.*, r.room_number
            FROM bills b
            JOIN rooms r ON b.room_id = r.room_id
            WHERE b.contract_id = ?
            ORDER BY b.billing_month DESC
        `;
        const [rows] = await db.execute(query, [contractId]);
        return rows.map(r => this.formatBillRow(r));
    }

    static async getBillsByRoom(roomId, limit = 12) {
        // MySQL 8 rejects a number bound to LIMIT/OFFSET, so checked integers go into the SQL.
        const safeLimit = Math.max(parseInt(limit, 10) || 12, 1);
        const query = `
            SELECT b.*, c.tenant_id, u.full_name as tenant_name
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN users u ON c.tenant_id = u.user_id
            WHERE b.room_id = ?
            ORDER BY b.billing_month DESC
            LIMIT ${safeLimit}
        `;
        const [rows] = await db.execute(query, [roomId]);
        return rows.map(r => this.formatBillRow(r));
    }

    static async getTenantBills(tenantId) {
        const query = `
            SELECT b.*, r.room_number, bld.name as building_name
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            WHERE c.tenant_id = ?
            ORDER BY b.billing_month DESC
        `;
        const [rows] = await db.execute(query, [tenantId]);
        return rows.map(r => this.formatBillRow(r));
    }

    static formatBillCode(billingMonth, billId) {
        if (!billingMonth) return `#HD-${String(billId || 0).padStart(6, '0')}`;
        const d = new Date(billingMonth);
        if (Number.isNaN(d.getTime())) return `#HD-${String(billId || 0).padStart(6, '0')}`;
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        return `#HD-${y}${m}`;
    }

    static async getBaseUtilityPrice(landlordId, type) {
        const [rows] = await db.execute(
            `SELECT price FROM utility_configs WHERE landlord_id = ? AND type = ? ORDER BY from_index ASC LIMIT 1`,
            [landlordId, type]
        );
        return rows[0] ? parseFloat(rows[0].price) : null;
    }

    static async getTenantSummary(tenantId) {
        const [rows] = await db.execute(`
            SELECT b.*,
                   r.room_number,
                   bld.name AS building_name,
                   bld.landlord_id,
                   ul.full_name AS landlord_name,
                   ul.phone_number AS landlord_phone
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            JOIN users ul ON bld.landlord_id = ul.user_id
            WHERE c.tenant_id = ? AND b.status <> 'cancelled'
            ORDER BY b.billing_month DESC, b.bill_id DESC
        `, [tenantId]);

        const formatted = rows.map(r => {
            const base = this.formatBillRow(r);
            const fees = this.normalizeServiceFees(r.service_fees);
            return {
                ...base,
                bill_code: this.formatBillCode(r.billing_month, r.bill_id),
                total_amount: parseFloat(r.total_amount || 0),
                service_fees_parsed: fees,
                service_fees_label: Object.keys(fees).length > 0 ? Object.keys(fees).join(', ') : 'Không có phí dịch vụ',
                landlord_id: r.landlord_id,
                landlord_name: r.landlord_name,
                landlord_phone: r.landlord_phone,
            };
        });

        const totalPaid = formatted
            .filter(b => b.status === 'paid')
            .reduce((sum, b) => sum + b.total_amount, 0);

        const unpaidBills = formatted.filter(b => ['pending', 'confirmed', 'overdue'].includes(b.status));
        const payableBills = formatted.filter(b => ['confirmed', 'overdue'].includes(b.status));
        const pendingApprovalBills = formatted.filter(b => b.status === 'pending_approval');

        const currentDebt = unpaidBills.reduce((sum, b) => sum + b.total_amount, 0);
        const payableTotal = payableBills.reduce((sum, b) => sum + b.total_amount, 0);
        const pendingApprovalTotal = pendingApprovalBills.reduce((sum, b) => sum + b.total_amount, 0);

        // Pick the most urgent unpaid bill: overdue > confirmed > pending, earliest due_date
        const priority = { overdue: 0, confirmed: 1, pending: 2 };
        const sortedUnpaid = [...unpaidBills].sort((a, b) => {
            const pa = priority[a.status] ?? 9;
            const pb = priority[b.status] ?? 9;
            if (pa !== pb) return pa - pb;
            const da = a.due_date ? new Date(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
            const dbTime = b.due_date ? new Date(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
            return da - dbTime;
        });

        let currentBill = sortedUnpaid[0] || pendingApprovalBills[0] || null;
        if (currentBill) {
            const eConsumption = Number(currentBill.electricity_consumption || 0);
            const wConsumption = Number(currentBill.water_consumption || 0);
            const eAmount = Number(currentBill.electric_cost || 0);
            const wAmount = Number(currentBill.water_cost || 0);

            const [baseElec, baseWater] = await Promise.all([
                this.getBaseUtilityPrice(currentBill.landlord_id, 'electricity'),
                this.getBaseUtilityPrice(currentBill.landlord_id, 'water'),
            ]);

            currentBill = {
                ...currentBill,
                electricity_unit_price: eConsumption > 0 && eAmount > 0 ? Math.round(eAmount / eConsumption) : baseElec,
                water_unit_price: wConsumption > 0 && wAmount > 0 ? Math.round(wAmount / wConsumption) : baseWater,
            };
        }

        // Earliest due date among unpaid bills
        const withDue = unpaidBills.filter(b => b.due_date);
        withDue.sort((a, b) => new Date(a.due_date) - new Date(b.due_date));
        const nextDueDate = withDue[0]?.due_date || null;

        let daysUntilDue = null;
        if (nextDueDate) {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const due = new Date(`${String(nextDueDate).slice(0, 10)}T00:00:00`);
            daysUntilDue = Math.round((due - today) / (1000 * 60 * 60 * 24));
        }

        const yearSet = new Set(formatted.map(b => b.year).filter(Boolean));
        const availableYears = [...yearSet].sort((a, b) => b - a);

        return {
            totalPaid,
            currentDebt,
            payableTotal,
            pendingApprovalTotal,
            unpaidCount: unpaidBills.length,
            payableCount: payableBills.length,
            nextDueDate,
            daysUntilDue,
            currentBill,
            payableBillIds: payableBills.map(b => b.bill_id),
            payableLandlords: [...new Map(payableBills.map(b => [b.landlord_id, { name: b.landlord_name, phone: b.landlord_phone }])).values()],
            availableYears,
        };
    }

    static async getTenantHistory(tenantId, { year, status, page = 1, limit = 5 } = {}) {
        const where = ['c.tenant_id = ?', "b.status <> 'cancelled'"];
        const params = [tenantId];

        if (year && year !== 'all') {
            where.push('YEAR(b.billing_month) = ?');
            params.push(Number(year));
        }
        if (status && status !== 'all') {
            where.push('b.status = ?');
            params.push(status);
        }

        const whereSql = where.join(' AND ');
        const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 5, 1), 50);
        const safePage = Math.max(parseInt(page, 10) || 1, 1);
        const offset = (safePage - 1) * safeLimit;

        const [[countRow]] = await db.execute(`
            SELECT COUNT(*) AS total
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            WHERE ${whereSql}
        `, params);
        const total = Number(countRow?.total || 0);

        const [rows] = await db.execute(`
            SELECT b.bill_id, b.billing_month, b.paid_at, b.due_date, b.payment_method,
                   b.total_amount, b.status, b.transaction_ref,
                   r.room_number, bld.name AS building_name
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            WHERE ${whereSql}
            ORDER BY b.billing_month DESC, b.bill_id DESC
            LIMIT ${safeLimit} OFFSET ${offset}
        `, params);

        const items = rows.map(row => {
            const billingDate = new Date(row.billing_month);
            const month = billingDate.getMonth() + 1;
            const rowYear = billingDate.getFullYear();
            return {
                bill_id: row.bill_id,
                bill_code: this.formatBillCode(row.billing_month, row.bill_id),
                transaction_code: row.transaction_ref || `#GD-${String(row.bill_id).padStart(6, '0')}`,
                billing_month: row.billing_month,
                month,
                year: rowYear,
                paid_at: row.paid_at,
                due_date: row.due_date,
                payment_method: row.payment_method,
                total_amount: parseFloat(row.total_amount || 0),
                status: row.status,
                room_number: row.room_number,
                building_name: row.building_name,
            };
        });

        return {
            items,
            pagination: {
                page: safePage,
                limit: safeLimit,
                total,
                totalPages: Math.max(1, Math.ceil(total / safeLimit)),
            },
        };
    }

    static async getPayableBillsForTenant(tenantId, billIds = null) {
        const params = [tenantId];
        let idFilter = '';
        if (Array.isArray(billIds) && billIds.length > 0) {
            const cleanIds = billIds.map(Number).filter(n => Number.isInteger(n) && n > 0);
            if (!cleanIds.length) return [];
            idFilter = ` AND b.bill_id IN (${cleanIds.map(() => '?').join(',')})`;
            params.push(...cleanIds);
        }

        const [rows] = await db.execute(`
            SELECT b.bill_id, b.room_id, b.total_amount, b.billing_month, b.status,
                   r.room_number, bld.landlord_id
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            WHERE c.tenant_id = ?
              AND b.status IN ('confirmed', 'overdue')${idFilter}
            ORDER BY b.due_date ASC, b.bill_id ASC
        `, params);
        return rows;
    }

    // Only the tenant's own unpaid invoices move to "waiting for the landlord".
    static async submitCashPayment(tenantId, billIds, transactionRef) {
        const cleanIds = billIds.map(Number).filter(n => Number.isInteger(n) && n > 0);
        if (!cleanIds.length) return 0;

        const [result] = await db.execute(`
            UPDATE bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            SET b.status = 'pending_approval',
                b.payment_method = 'cash',
                b.payment_proof_url = NULL,
                b.payment_note = NULL,
                b.transaction_ref = ?
            WHERE c.tenant_id = ?
              AND b.bill_id IN (${cleanIds.map(() => '?').join(',')})
              AND b.status IN ('confirmed', 'overdue')
        `, [transactionRef, tenantId, ...cleanIds]);

        return result.affectedRows;
    }

    static async getLandlordBills(landlordId, filters = {}) {
        let query = `
            SELECT b.*, r.room_number, bld.name as building_name,
                   u.full_name as tenant_name
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            JOIN users u ON c.tenant_id = u.user_id
            WHERE bld.landlord_id = ?
        `;

        const params = [landlordId];

        if (filters.status) {
            query += ' AND b.status = ?';
            params.push(filters.status);
        }

        if (filters.month) {
            query += ' AND b.billing_month = ?';
            params.push(filters.month);
        }

        query += ' ORDER BY b.billing_month DESC, b.created_at DESC';

        const [rows] = await db.execute(query, params);
        return rows.map(r => this.formatBillRow(r));
    }

    // ==================== Invoice Calculation ====================

    // Unit prices: the price written into the contract wins, otherwise the
    // landlord's utility configuration (electricity may be tiered).
    static async getPricing(contract) {
        let commitments = contract.service_commitments || {};
        if (typeof commitments === 'string') {
            try {
                commitments = JSON.parse(commitments) || {};
            } catch {
                commitments = {};
            }
        }

        const [configs] = await db.execute(
            'SELECT type, from_index, to_index, price FROM utility_configs WHERE landlord_id = ? ORDER BY from_index ASC',
            [contract.landlord_id]
        );

        const tiersFor = (type, fallbackPrice) => {
            const fixed = Number(commitments[type]?.price);
            if (fixed > 0) return [{ from_index: 0, to_index: null, price: fixed }];
            const tiers = configs.filter(c => c.type === type);
            if (!tiers.length) return [{ from_index: 0, to_index: null, price: fallbackPrice }];
            // Water has always been charged at a single rate.
            return type === 'water' ? [{ ...tiers[0], from_index: 0, to_index: null }] : tiers;
        };

        return {
            electricity: tiersFor('electricity', 3500),
            water: tiersFor('water', 20000)
        };
    }

    static costForConsumption(consumption, tiers) {
        let total = 0;
        let remaining = consumption;

        for (const tier of tiers) {
            if (remaining <= 0) break;
            const size = tier.to_index ? tier.to_index - (tier.from_index || 0) : Infinity;
            const used = Math.min(remaining, size);
            total += used * Number(tier.price);
            remaining -= used;
        }

        return Math.round(total);
    }

    // Where this month's meter starts: the previous invoice of the contract,
    // else the index recorded at handover, else unknown (the landlord types it).
    static async getOldReading(contract, type, billingMonth) {
        const field = type === 'electricity' ? 'electricity_new' : 'water_new';
        const [rows] = await db.execute(
            `SELECT ${field} AS reading FROM bills
             WHERE contract_id = ? AND status <> 'cancelled' AND ${field} IS NOT NULL AND billing_month < ?
             ORDER BY billing_month DESC, bill_id DESC LIMIT 1`,
            [contract.contract_id, billingMonth]
        );
        if (rows.length) return { value: Number(rows[0].reading), source: 'previous_bill' };

        const handover = type === 'electricity' ? contract.handover_electricity_index : contract.handover_water_index;
        if (handover !== null && handover !== undefined) return { value: Number(handover), source: 'handover' };

        return { value: null, source: null };
    }

    // True when the usage is more than 3 times the room's recent average,
    // which usually means a typo in the new reading.
    static async isAbnormalConsumption(roomId, type, consumption) {
        const field = type === 'electricity' ? 'electricity_consumption' : 'water_consumption';
        const [rows] = await db.execute(
            `SELECT AVG(sub.consumption) AS avg_consumption
             FROM (
                 SELECT ${field} AS consumption FROM bills
                 WHERE room_id = ? AND ${field} IS NOT NULL AND status <> 'cancelled'
                 ORDER BY billing_month DESC
                 LIMIT 3
             ) sub`,
            [roomId]
        );
        const average = Number(rows[0]?.avg_consumption || 0);
        return average > 0 && consumption > average * 3;
    }

    static async findByContractAndMonth(contractId, billingMonth, excludeBillId = null) {
        const [rows] = await db.execute(
            "SELECT bill_id FROM bills WHERE contract_id = ? AND billing_month = ? AND status <> 'cancelled' AND bill_id <> ? LIMIT 1",
            [contractId, billingMonth, excludeBillId || 0]
        );
        return rows[0]?.bill_id || null;
    }

    // One calculation for both the landlord's preview and the saved invoice.
    // `excludeBillId` is the invoice being edited, so it does not count as a duplicate of itself.
    static async buildInvoice(contract, input, excludeBillId = null) {
        const { billing_month } = input;
        const pricing = await this.getPricing(contract);
        const errors = [];

        const toReading = (value) => {
            if (value === undefined || value === null || String(value).trim() === '') return null;
            const number = Number(value);
            return Number.isInteger(number) && number >= 0 ? number : NaN;
        };

        const meter = async (type, label) => {
            const last = await this.getOldReading(contract, type, billing_month);
            const typedOld = toReading(input[`${type}_old`]);
            const old = last.source ? last.value : typedOld;
            const current = toReading(input[`${type}_new`]);
            const tiers = pricing[type];

            const line = {
                old,
                old_source: last.source,
                new: current,
                consumption: null,
                amount: null,
                unit_price: tiers.length === 1 ? Number(tiers[0].price) : null,
                unusual: false
            };

            if (old === null || Number.isNaN(old)) {
                errors.push(`Vui lòng nhập số ${label} cũ là số nguyên không âm.`);
            } else if (current === null) {
                errors.push(`Vui lòng nhập số ${label} mới.`);
            } else if (Number.isNaN(current)) {
                errors.push(`Số ${label} mới phải là số nguyên không âm.`);
            } else if (current < old) {
                errors.push(`Số ${label} mới không thể nhỏ hơn số cũ.`);
            } else {
                line.consumption = current - old;
                line.amount = this.costForConsumption(line.consumption, tiers);
                line.unusual = await this.isAbnormalConsumption(contract.room_id, type, line.consumption);
            }
            return line;
        };

        const electricity = await meter('electricity', 'điện');
        const water = await meter('water', 'nước');

        const typedRent = input.room_rent === undefined || String(input.room_rent).trim() === ''
            ? Number(contract.monthly_price)
            : Number(input.room_rent);
        if (!(typedRent >= 0)) errors.push('Tiền phòng không hợp lệ.');

        const serviceFees = this.normalizeServiceFees(contract.additional_services);
        // The service fee is per person per month, so it is multiplied by the headcount in the contract.
        const serviceFee = priceOf(contract.service_commitments, 'service');
        if (serviceFee) {
            const people = headcount(contract.occupants);
            serviceFees[`Phí dịch vụ (${people} người)`] = serviceFee * people;
        }
        const serviceTotal = Object.values(serviceFees).reduce((sum, fee) => sum + fee, 0);

        return {
            billing_month,
            room_rent: typedRent,
            electricity,
            water,
            service_fees: serviceFees,
            service_total: serviceTotal,
            total: errors.length ? null : typedRent + electricity.amount + water.amount + serviceTotal,
            errors,
            existing_bill_id: await this.findByContractAndMonth(contract.contract_id, billing_month, excludeBillId)
        };
    }

    // ==================== Editing and Deleting ====================

    // Only invoices nobody has started paying can still be changed or removed.
    static EDITABLE_STATUSES = ['confirmed', 'overdue'];

    // A later invoice starts its meters from this one, so its readings must stay put.
    static async hasLaterBill(contractId, billingMonth) {
        const [rows] = await db.execute(
            "SELECT bill_id FROM bills WHERE contract_id = ? AND billing_month > ? AND status <> 'cancelled' LIMIT 1",
            [contractId, billingMonth]
        );
        return rows.length > 0;
    }

    static async updateInvoice(billId, { due_date, invoice }) {
        const { room_rent, electricity, water, total } = invoice;
        const [result] = await db.execute(`
            UPDATE bills
            SET electricity_old = ?, electricity_new = ?, electricity_consumption = ?, electricity_amount = ?,
                water_old = ?, water_new = ?, water_consumption = ?, water_amount = ?,
                room_rent = ?, total_amount = ?, due_date = ?,
                status = IF(? < CURDATE(), 'overdue', 'confirmed')
            WHERE bill_id = ? AND status IN ('confirmed', 'overdue')
        `, [
            electricity.old, electricity.new, electricity.consumption, electricity.amount,
            water.old, water.new, water.consumption, water.amount,
            room_rent, total, due_date,
            due_date, billId
        ]);
        return result.affectedRows > 0;
    }

    // The row is removed for good, which also frees the month for a new invoice
    // (the table allows one invoice per contract and month).
    static async deleteUnpaid(billId) {
        const [result] = await db.execute(
            "DELETE FROM bills WHERE bill_id = ? AND status IN ('confirmed', 'overdue')",
            [billId]
        );
        return result.affectedRows > 0;
    }

    // A QR code made before the change still carries the old amount, so it must stop working.
    static async expirePaymentIntents(tenantId, billId) {
        const [intents] = await db.execute(
            "SELECT intent_id, bill_ids FROM bill_payment_intents WHERE tenant_id = ? AND status IN ('pending', 'matched')",
            [tenantId]
        );
        const affected = intents.filter((intent) => {
            const ids = typeof intent.bill_ids === 'string' ? JSON.parse(intent.bill_ids || '[]') : intent.bill_ids;
            return Array.isArray(ids) && ids.map(Number).includes(Number(billId));
        });
        for (const intent of affected) {
            await db.execute("UPDATE bill_payment_intents SET status = 'expired' WHERE intent_id = ?", [intent.intent_id]);
        }
        return affected.length;
    }

    // ==================== Status Updates ====================

    static async markAsPaid(billId, paymentData) {
        const {
            payment_method = 'transfer',
            payment_proof_url,
            payment_note,
            transaction_ref
        } = paymentData;

        const query = `
            UPDATE bills
            SET status = 'paid',
                paid_at = NOW(),
                payment_method = ?,
                payment_proof_url = ?,
                payment_note = ?,
                transaction_ref = ?
            WHERE bill_id = ? AND status IN ('confirmed', 'overdue')
        `;

        const [result] = await db.execute(query, [
            payment_method, payment_proof_url, payment_note, transaction_ref, billId
        ]);

        return result.affectedRows > 0;
    }

    static async approvePayment(billId, landlordId) {
        const query = `
            UPDATE bills
            SET status = 'paid',
                paid_at = NOW(),
                confirmed_by = ?
            WHERE bill_id = ? AND status = 'pending_approval'
        `;

        const [result] = await db.execute(query, [landlordId, billId]);
        return result.affectedRows > 0;
    }

    // The landlord never got the cash, so the invoice becomes payable again.
    static async rejectCashPayment(billId) {
        const query = `
            UPDATE bills
            SET status = IF(due_date < CURDATE(), 'overdue', 'confirmed'),
                payment_method = NULL,
                transaction_ref = NULL
            WHERE bill_id = ? AND status = 'pending_approval' AND payment_method = 'cash'
        `;

        const [result] = await db.execute(query, [billId]);
        return result.affectedRows > 0;
    }

    static async checkOverdueBills() {
        const query = `
            UPDATE bills
            SET status = 'overdue'
            WHERE status IN ('pending', 'confirmed')
              AND due_date < CURDATE()
        `;

        const [result] = await db.execute(query);
        return result.affectedRows;
    }
}

module.exports = Bill;
