const db = require('../config/database');

class Bill {
    // ==================== CRUD Operations ====================

    static async create(billData) {
        const {
            contract_id,
            room_id,
            billing_month,
            electricity_old,
            water_old,
            room_rent,
            service_fees = {},
            due_date
        } = billData;

        const query = `
            INSERT INTO bills (
                contract_id, room_id, billing_month,
                electricity_old, water_old,
                room_rent, service_fees, due_date, total_amount
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const [result] = await db.execute(query, [
            contract_id, room_id, billing_month,
            electricity_old, water_old,
            room_rent, JSON.stringify(service_fees), due_date,
            room_rent // Initial total = room rent
        ]);

        return result.insertId;
    }

    static formatBillRow(row) {
        if (!row) return null;

        // Parse service_fees to calculate total service price
        let servicePrice = 0;
        try {
            const fees = typeof row.service_fees === 'string' ? JSON.parse(row.service_fees || '{}') : row.service_fees || {};
            servicePrice = Object.values(fees).reduce((sum, val) => sum + parseFloat(val || 0), 0);
        } catch (e) {
            console.error("Error parsing service_fees:", e);
        }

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
            service_price: servicePrice,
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
                   ul.phone_number as landlord_phone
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

    static parseServiceFees(raw) {
        if (!raw) return {};
        if (typeof raw === 'object') return raw;
        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch {
            return {};
        }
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
                   ul.bank_name AS landlord_bank_name,
                   ul.bank_account_number AS landlord_bank_account_number,
                   ul.bank_account_name AS landlord_bank_account_name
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
            const fees = this.parseServiceFees(r.service_fees);
            return {
                ...base,
                bill_code: this.formatBillCode(r.billing_month, r.bill_id),
                total_amount: parseFloat(r.total_amount || 0),
                service_fees_parsed: fees,
                service_fees_label: Object.keys(fees).length > 0 ? Object.keys(fees).join(', ') : 'Không có phí dịch vụ',
                landlord_id: r.landlord_id,
                landlord_name: r.landlord_name,
                landlord_bank_name: r.landlord_bank_name,
                landlord_bank_account_number: r.landlord_bank_account_number,
                landlord_bank_account_name: r.landlord_bank_account_name,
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
                   r.room_number, bld.landlord_id,
                   ul.bank_name, ul.bank_account_number, ul.bank_account_name
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            JOIN users ul ON bld.landlord_id = ul.user_id
            WHERE c.tenant_id = ?
              AND b.status IN ('confirmed', 'overdue')${idFilter}
            ORDER BY b.due_date ASC, b.bill_id ASC
        `, params);
        return rows;
    }

    static async submitBulkPayment(tenantId, billIds, paymentData) {
        const { payment_method = 'transfer', payment_proof_url, payment_note, transaction_ref } = paymentData;
        const safeMethod = ['cash', 'transfer', 'qr'].includes(payment_method) ? payment_method : 'transfer';
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const cleanIds = billIds.map(Number).filter(n => Number.isInteger(n) && n > 0);
            if (!cleanIds.length) {
                await connection.rollback();
                return { count: 0, totalAmount: 0 };
            }
            const placeholders = cleanIds.map(() => '?').join(',');
            const [eligible] = await connection.execute(`
                SELECT b.bill_id, b.total_amount
                FROM bills b
                JOIN contracts c ON b.contract_id = c.contract_id
                WHERE c.tenant_id = ?
                  AND b.bill_id IN (${placeholders})
                  AND b.status IN ('confirmed', 'overdue')
            `, [tenantId, ...cleanIds]);

            if (!eligible.length) {
                await connection.rollback();
                return { count: 0, totalAmount: 0 };
            }

            const eligibleIds = eligible.map(r => r.bill_id);
            const totalAmount = eligible.reduce((s, r) => s + parseFloat(r.total_amount || 0), 0);
            const updPlaceholders = eligibleIds.map(() => '?').join(',');

            await connection.execute(`
                UPDATE bills
                SET status = 'pending_approval',
                    payment_method = ?,
                    payment_proof_url = ?,
                    payment_note = ?,
                    transaction_ref = ?
                WHERE bill_id IN (${updPlaceholders})
                  AND status IN ('confirmed', 'overdue')
            `, [safeMethod, payment_proof_url, payment_note || null, transaction_ref, ...eligibleIds]);

            await connection.commit();
            return { count: eligibleIds.length, totalAmount };
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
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

    // ==================== Meter Reading Updates ====================

    static async updateMeterReading(billId, type, newReading, imageUrl, confidence) {
        const bill = await this.getById(billId);
        if (!bill) throw new Error('Bill not found');

        const oldReading = type === 'electricity' ? bill.electricity_old : bill.water_old;

        // Validation
        if (newReading < oldReading) {
            throw new Error(`Số ${type === 'electricity' ? 'điện' : 'nước'} mới không thể nhỏ hơn số cũ`);
        }

        const consumption = newReading - oldReading;

        // Check abnormal consumption
        await this.checkAbnormalConsumption(bill.room_id, type, consumption);

        const field = type === 'electricity' ? 'electricity' : 'water';
        const query = `
            UPDATE bills
            SET ${field}_new = ?,
                ${field}_consumption = ?,
                ${field}_image_url = ?,
                ${field}_ocr_confidence = ?
            WHERE bill_id = ?
        `;

        await db.execute(query, [newReading, consumption, imageUrl, confidence, billId]);

        return { newReading, consumption };
    }

    static async checkAbnormalConsumption(roomId, type, consumption) {
        // BUG FIX #4: LIMIT inside AVG() is not valid SQL — it does not restrict rows before averaging.
        // Fix: use a subquery to first SELECT the last 3 months, then AVG over that subset.
        const query = `
            SELECT AVG(sub.consumption) as avg_consumption
            FROM (
                SELECT ${type}_consumption as consumption
                FROM bills
                WHERE room_id = ? 
                  AND ${type}_consumption IS NOT NULL
                  AND status != 'cancelled'
                ORDER BY billing_month DESC
                LIMIT 3
            ) sub
        `;

        const [rows] = await db.execute(query, [roomId]);
        const avgConsumption = rows[0]?.avg_consumption || 0;

        if (avgConsumption > 0 && consumption > avgConsumption * 3) {
            // Log warning - will be picked up by notification service
            console.warn(`⚠️ Abnormal consumption detected for room ${roomId}: ${consumption} vs avg ${avgConsumption}`);
        }
    }

    // ==================== Calculation Logic ====================

    static async calculateElectricityCost(consumption, billId) {
        // Get contract and utility config from it
        const query = `
            SELECT c.service_commitments, b.room_id, bld.landlord_id
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            WHERE b.bill_id = ?
        `;
        const [rows] = await db.execute(query, [billId]);
        if (rows.length === 0) return 0;

        const { service_commitments, landlord_id } = rows[0];
        const commitments = typeof service_commitments === 'string' ? JSON.parse(service_commitments) : service_commitments || {};

        let price = null;
        if (commitments.electricity && commitments.electricity.price) {
            price = commitments.electricity.price;
        }

        if (price !== null) {
            return consumption * price;
        }

        // Fallback to tiered pricing (Landlord Config)
        const tierQuery = `
            SELECT from_index, to_index, price
            FROM utility_configs
            WHERE landlord_id = ? AND type = 'electricity'
            ORDER BY from_index ASC
        `;
        const [tiers] = await db.execute(tierQuery, [landlord_id]);

        if (tiers.length === 0) {
            // Second fallback: default flat rate
            return consumption * 3500;
        }

        let total = 0;
        let remaining = consumption;

        for (const tier of tiers) {
            if (remaining <= 0) break;

            const from = tier.from_index || 0;
            const to = tier.to_index || Infinity;
            const tierRange = to - from;

            const usedInTier = Math.min(remaining, tierRange);
            total += usedInTier * tier.price;
            remaining -= usedInTier;
        }

        return total;
    }

    static async calculateWaterCost(consumption, billId) {
        const query = `
            SELECT c.service_commitments, bld.landlord_id
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN buildings bld ON r.building_id = bld.building_id
            WHERE b.bill_id = ?
        `;
        const [rows] = await db.execute(query, [billId]);
        if (rows.length === 0) return 0;

        const { service_commitments, landlord_id } = rows[0];
        const commitments = typeof service_commitments === 'string' ? JSON.parse(service_commitments) : service_commitments || {};

        if (commitments.water && commitments.water.price) {
            return consumption * commitments.water.price;
        }

        // Fallback to landlord config
        const configQuery = `
            SELECT price FROM utility_configs
            WHERE landlord_id = ? AND type = 'water'
            LIMIT 1
        `;
        const [config] = await db.execute(configQuery, [landlord_id]);
        const pricePerUnit = config[0]?.price || 20000;

        return consumption * pricePerUnit;
    }

    static async calculateTotalAmount(billId) {
        console.log(`[BillModel] ---------------- CALCULATE START Bill ID: ${billId} ----------------`);
        const bill = await this.getById(billId);
        if (!bill) throw new Error('Bill not found');

        // Fetch Contract Details for Pricing
        const query = `
            SELECT c.monthly_price, c.service_commitments, c.additional_services
            FROM bills b
            JOIN contracts c ON b.contract_id = c.contract_id
            WHERE b.bill_id = ?
        `;
        const [rows] = await db.execute(query, [billId]);

        if (rows.length === 0) throw new Error('Contract not found for bill');
        const contract = rows[0];

        // 1. Room Rent
        let total = parseFloat(contract.monthly_price);
        console.log(`[BillModel] 1. Room Rent: ${total} (Contract Price: ${contract.monthly_price})`);

        await db.execute('UPDATE bills SET room_rent = ? WHERE bill_id = ?', [total, billId]);

        // 2. Service Fees
        let additionalServices = contract.additional_services;
        if (typeof additionalServices === 'string') {
            additionalServices = JSON.parse(additionalServices || '{}');
        } else {
            additionalServices = additionalServices || {};
        }

        const serviceFeeTotal = Object.values(additionalServices).reduce((sum, fee) => sum + parseFloat(fee || 0), 0);
        console.log(`[BillModel] 2. Service Fees: ${serviceFeeTotal} (From: ${JSON.stringify(additionalServices)})`);

        await db.execute('UPDATE bills SET service_fees = ? WHERE bill_id = ?', [JSON.stringify(additionalServices), billId]);

        total += serviceFeeTotal;
        console.log(`[BillModel] > Total after Services: ${total}`);

        // 3. Electricity
        if (bill.electricity_consumption) {
            const electricityCost = await this.calculateElectricityCost(bill.electricity_consumption, billId);
            console.log(`[BillModel] 3. Electricity Cost: ${electricityCost} (Consumption: ${bill.electricity_consumption})`);

            await db.execute(
                'UPDATE bills SET electricity_amount = ? WHERE bill_id = ?',
                [electricityCost, billId]
            );
            total += electricityCost;
            console.log(`[BillModel] > Total after Electricity: ${total}`);
        } else {
            console.log(`[BillModel] 3. Electricity: Skipped (Consumption null/0)`);
        }

        // 4. Water
        if (bill.water_consumption) {
            const waterCost = await this.calculateWaterCost(bill.water_consumption, billId);
            console.log(`[BillModel] 4. Water Cost: ${waterCost} (Consumption: ${bill.water_consumption})`);

            await db.execute(
                'UPDATE bills SET water_amount = ? WHERE bill_id = ?',
                [waterCost, billId]
            );
            total += waterCost;
            console.log(`[BillModel] > Total after Water: ${total}`);
        } else {
            console.log(`[BillModel] 4. Water: Skipped (Consumption null/0)`);
        }

        // Subtract discount
        const discount = bill.discount || 0;
        total -= discount;
        console.log(`[BillModel] 5. Discount: ${discount}`);

        // Update total
        console.log(`[BillModel] FINAL TOTAL TO UPDATE: ${total}`);
        const [result] = await db.execute(
            'UPDATE bills SET total_amount = ? WHERE bill_id = ?',
            [total, billId]
        );
        console.log(`[BillModel] Update Result: ${result.affectedRows} rows affected`);
        console.log(`[BillModel] ---------------- CALCULATE END ----------------`);

        return total;
    }

    // ==================== Status Updates ====================

    static async confirmBill(billId, landlordId) {
        const query = `
            UPDATE bills
            SET status = 'confirmed',
                confirmed_at = NOW(),
                confirmed_by = ?
            WHERE bill_id = ? AND status IN ('pending', 'overdue')
        `;

        const [result] = await db.execute(query, [landlordId, billId]);
        return result.affectedRows > 0;
    }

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

    static async submitPayment(billId, paymentData) {
        const {
            payment_method = 'transfer',
            payment_proof_url,
            payment_note,
            transaction_ref
        } = paymentData;

        // Status becomes 'pending_approval' waiting for landlord
        const query = `
            UPDATE bills
            SET status = 'pending_approval',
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

    // ==================== Auto Generation ====================

    static async autoGenerateBillsForMonth(year, month) {
        // Get all active contracts
        const query = `
            SELECT c.contract_id, c.room_id, c.monthly_price, c.tenant_id,
                   r.room_number
            FROM contracts c
            JOIN rooms r ON c.room_id = r.room_id
            WHERE c.status = 'active'
        `;

        const [contracts] = await db.execute(query);
        const billingMonth = `${year}-${String(month).padStart(2, '0')}-01`;

        let created = 0;

        for (const contract of contracts) {
            // Check if bill already exists
            const [existing] = await db.execute(
                'SELECT bill_id FROM bills WHERE contract_id = ? AND billing_month = ?',
                [contract.contract_id, billingMonth]
            );

            if (existing.length > 0) continue;

            // Get last month's readings
            const lastMonth = new Date(year, month - 2, 1); // month - 1 - 1
            const lastMonthStr = lastMonth.toISOString().substring(0, 10);

            const [lastBill] = await db.execute(
                'SELECT electricity_new, water_new FROM bills WHERE contract_id = ? AND billing_month = ?',
                [contract.contract_id, lastMonthStr]
            );

            const electricityOld = lastBill[0]?.electricity_new || 0;
            const waterOld = lastBill[0]?.water_new || 0;

            // Create new bill
            const dueDate = new Date(year, month - 1, 10); // Due on 10th of the month

            await this.create({
                contract_id: contract.contract_id,
                room_id: contract.room_id,
                billing_month: billingMonth,
                electricity_old: electricityOld,
                water_old: waterOld,
                room_rent: contract.monthly_price,
                service_fees: {}, // Will be filled later
                due_date: dueDate.toISOString().substring(0, 10)
            });

            created++;
        }

        return created;
    }
}

module.exports = Bill;
