const Bill = require('../models/billModel');
const Contract = require('../models/contractModel');
const Notification = require('../models/notificationModel');
const { buildVietQRUrl } = require('../utils/vietqr');
const { getUserId, getBillForLandlord, getBillForTenant } = require('../middleware/ownershipMiddleware');

// ==================== Tenant Endpoints ====================

exports.getTenantBills = async (req, res) => {
    try {
        const tenantId = getUserId(req.user);
        const bills = await Bill.getTenantBills(tenantId);
        res.json(bills);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getTenantSummary = async (req, res) => {
    try {
        const summary = await Bill.getTenantSummary(getUserId(req.user));
        res.json(summary);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getTenantHistory = async (req, res) => {
    try {
        const { year, status, page, limit } = req.query;
        const result = await Bill.getTenantHistory(getUserId(req.user), { year, status, page, limit });
        res.json(result);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getPayAllQR = async (req, res) => {
    try {
        const tenantId = getUserId(req.user);
        const requestedIds = req.query.bill_ids ? String(req.query.bill_ids).split(',') : null;
        const payable = await Bill.getPayableBillsForTenant(tenantId, requestedIds);
        if (!payable.length) {
            return res.status(400).json({ message: 'Không có hóa đơn nào cần thanh toán.' });
        }

        const totalAmount = payable.reduce((sum, b) => sum + parseFloat(b.total_amount || 0), 0);
        const first = payable[0];
        const refCode = payable.length === 1
            ? `PHONG${first.room_number} HD${first.bill_id}`
            : `PHONG${first.room_number} THANHTOAN${payable.length}HD`;

        const bankConfigured = Boolean(first.bank_account_number);
        const qrUrl = buildVietQRUrl(first, totalAmount, refCode);

        res.json({
            success: true,
            billCount: payable.length,
            billIds: payable.map(b => b.bill_id),
            totalAmount,
            description: refCode,
            qrUrl,
            bankInfo: bankConfigured ? {
                bank: first.bank_name || 'Chưa rõ ngân hàng',
                accountNumber: first.bank_account_number,
                accountName: first.bank_account_name || ''
            } : null
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.payAllTenantBills = async (req, res) => {
    try {
        const tenantId = getUserId(req.user);
        const file = req.file;
        if (!file) {
            return res.status(400).json({ message: 'Vui lòng tải lên ảnh bằng chứng thanh toán.' });
        }

        let requestedIds = null;
        if (req.body.bill_ids) {
            try {
                const parsed = typeof req.body.bill_ids === 'string' ? JSON.parse(req.body.bill_ids) : req.body.bill_ids;
                if (Array.isArray(parsed) && parsed.length > 0) requestedIds = parsed;
            } catch {
                return res.status(400).json({ message: 'Danh sách hóa đơn không hợp lệ.' });
            }
        }

        const payable = await Bill.getPayableBillsForTenant(tenantId, requestedIds);
        if (!payable.length) {
            return res.status(400).json({ message: 'Không có hóa đơn nào ở trạng thái chờ thanh toán.' });
        }

        const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const randPart = String(Math.floor(100000 + Math.random() * 900000));
        const transactionRef = req.body.transaction_ref?.trim() || `#GD-${datePart}-${randPart}`;

        const result = await Bill.submitBulkPayment(tenantId, payable.map(b => b.bill_id), {
            payment_method: req.body.payment_method || 'qr',
            payment_proof_url: file.path,
            payment_note: req.body.payment_note || null,
            transaction_ref: transactionRef
        });

        if (!result.count) {
            return res.status(409).json({ message: 'Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại.' });
        }

        res.json({
            success: true,
            count: result.count,
            totalAmount: result.totalAmount,
            transactionRef,
            message: `Đã gửi bằng chứng thanh toán cho ${result.count} hóa đơn. Chủ nhà sẽ xác nhận sớm.`
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getBillDetail = async (req, res) => {
    try {
        const { id } = req.params;
        const bill = await Bill.getById(id);
        if (!bill) {
            return res.status(404).json({ message: 'Không tìm thấy hóa đơn' });
        }

        const actorId = getUserId(req.user);
        const landlordBill = req.user.role === 'landlord' ? await getBillForLandlord(id, actorId) : null;
        const tenantBill = req.user.role === 'tenant' ? await getBillForTenant(id, actorId) : null;
        if (!landlordBill && !tenantBill && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Không có quyền truy cập' });
        }

        res.json(bill);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.submitPaymentProof = async (req, res) => {
    try {
        const { id } = req.params;
        const { payment_note, transaction_ref } = req.body;
        const file = req.file;
        if (!file) return res.status(400).json({ message: 'Vui lòng tải lên bằng chứng thanh toán.' });
        const bill = await getBillForTenant(id, getUserId(req.user));
        if (!bill) return res.status(404).json({ message: 'Không tìm thấy hóa đơn hoặc bạn không có quyền cập nhật.' });
        if (!['confirmed', 'overdue'].includes(bill.status)) {
            return res.status(400).json({ message: 'Hóa đơn chưa ở trạng thái chờ thanh toán.' });
        }

        const paymentData = {
            payment_method: 'transfer',
            payment_proof_url: file.path,
            payment_note: payment_note || null,
            transaction_ref: transaction_ref || null
        };

        if (!await Bill.submitPayment(id, paymentData)) {
            return res.status(409).json({ message: 'Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại.' });
        }

        res.json({
            success: true,
            message: 'Đã ghi nhận thanh toán. Chủ nhà sẽ xác nhận sớm.'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ==================== Landlord Endpoints ====================

exports.getLandlordBills = async (req, res) => {
    try {
        const landlordId = getUserId(req.user);
        const filters = {
            status: req.query.status,
            month: req.query.month
        };

        const bills = await Bill.getLandlordBills(landlordId, filters);

        // Calculate stats
        const stats = {
            total: bills.length,
            pending: bills.filter(b => b.status === 'pending').length,
            confirmed: bills.filter(b => b.status === 'confirmed').length,
            paid: bills.filter(b => b.status === 'paid').length,
            overdue: bills.filter(b => b.status === 'overdue').length,
            totalRevenue: bills.filter(b => b.status === 'paid')
                .reduce((sum, b) => sum + parseFloat(b.total_amount), 0)
        };

        res.json({ bills, stats });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.approvePayment = async (req, res) => {
    try {
        const { id } = req.params;
        const landlordId = getUserId(req.user);

        const bill = await getBillForLandlord(id, landlordId);
        if (!bill) return res.status(404).json({ message: 'Bill not found' });
        if (bill.status !== 'pending_approval') {
            return res.status(400).json({ message: 'Chỉ hóa đơn đang chờ duyệt thanh toán mới có thể xác nhận.' });
        }

        if (!await Bill.approvePayment(id, landlordId)) {
            return res.status(409).json({ message: 'Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại.' });
        }

        res.json({
            success: true,
            message: 'Đã xác nhận thanh toán thành công'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.landlordMarkAsPaid = async (req, res) => {
    try {
        const { id } = req.params;
        const { payment_method = 'cash', payment_note } = req.body;
        const landlordId = getUserId(req.user);
        const bill = await getBillForLandlord(id, landlordId);
        if (!bill) return res.status(404).json({ message: 'Bill not found' });
        if (!['confirmed', 'overdue'].includes(bill.status)) {
            return res.status(400).json({ message: 'Chỉ hóa đơn chưa thu mới có thể đánh dấu đã thanh toán.' });
        }

        const paymentData = {
            payment_method,
            payment_note: payment_note || null,
            payment_proof_url: null,
            transaction_ref: 'CASH-' + Date.now()
        };

        // If landlord marks as paid, it goes straight to paid, or uses the old markAsPaid but we should use approvePayment if we want consistancy 
        // But markAsPaid is fine for "Manual Cash Received". 
        // Let's keep markAsPaid existing logic for 'Cash' but ensure it sets status='paid'.
        // My Bill.markAsPaid sets status='paid'. That is fine.

        if (!await Bill.markAsPaid(id, paymentData)) {
            return res.status(409).json({ message: 'Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại.' });
        }

        res.json({
            success: true,
            message: 'Đã đánh dấu hóa đơn là đã thanh toán'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ==================== VietQR Generation ====================

exports.generateVietQR = async (req, res) => {
    try {
        const { id } = req.params;
        const bill = await Bill.getById(id);
        if (!bill) {
            return res.status(404).json({ message: 'Không tìm thấy hóa đơn' });
        }
        if (bill.status === 'paid' || bill.status === 'cancelled') {
            return res.status(400).json({ message: 'Hóa đơn không còn có thể thanh toán.' });
        }
        const actorId = getUserId(req.user);
        const landlordBill = req.user.role === 'landlord' ? await getBillForLandlord(id, actorId) : null;
        const tenantBill = req.user.role === 'tenant' ? await getBillForTenant(id, actorId) : null;
        if (!landlordBill && !tenantBill && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Không có quyền truy cập' });
        }

        // Get landlord bank info
        const [landlord] = await require('../config/database').execute(
            `SELECT u.bank_name, u.bank_account_number, u.bank_account_name
             FROM buildings b 
             JOIN rooms r ON b.building_id = r.building_id
             JOIN users u ON b.landlord_id = u.user_id
             WHERE r.room_id = ?`,
            [bill.room_id]
        );

        if (!landlord[0] || !landlord[0].bank_account_number) {
            return res.status(400).json({
                message: 'Chủ nhà chưa cấu hình thông tin ngân hàng'
            });
        }

        const month = new Date(bill.billing_month).toISOString().substring(0, 7);
        const description = `PHONG${bill.room_number} THANG${month}`;

        const qrUrl = buildVietQRUrl(landlord[0], bill.total_amount, description);
        if (!qrUrl) {
            return res.status(400).json({ message: 'Chưa nhận diện được ngân hàng của chủ nhà để tạo mã QR.' });
        }

        res.json({
            success: true,
            qrUrl,
            bankInfo: {
                bank: landlord[0].bank_name,
                accountNumber: landlord[0].bank_account_number,
                accountName: landlord[0].bank_account_name
            },
            amount: bill.total_amount,
            description
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ==================== Invoice Creation ====================

// The landlord's active contract plus the validated billing month, or an error.
const loadBillableContract = async (req) => {
    const fail = (status, message) => Object.assign(new Error(message), { status });
    const { contract_id, billing_month } = req.body;
    if (!contract_id) throw fail(400, 'Vui lòng chọn hợp đồng.');
    const month = /^(\d{4}-(0[1-9]|1[0-2]))(-\d{2})?$/.exec(String(billing_month || ''));
    if (!month) throw fail(400, 'Vui lòng chọn kỳ hóa đơn.');

    const contract = await Contract.getById(contract_id);
    if (!contract || Number(contract.landlord_id) !== Number(getUserId(req.user))) {
        throw fail(403, 'Hợp đồng không thuộc quyền quản lý của bạn.');
    }
    if (contract.status !== 'active') {
        throw fail(400, 'Chỉ hợp đồng đang hoạt động mới được tạo hóa đơn.');
    }
    if (!contract.tenant_name) {
        throw fail(400, 'Tài khoản người thuê của hợp đồng này không còn tồn tại nên không thể gửi hóa đơn.');
    }
    return { contract, billingMonth: `${month[1]}-01` };
};

exports.previewBill = async (req, res) => {
    try {
        const { contract, billingMonth } = await loadBillableContract(req);
        res.json(await Bill.buildInvoice(contract, { ...req.body, billing_month: billingMonth }));
    } catch (error) {
        res.status(error.status || 500).json({ message: error.message });
    }
};

exports.createBill = async (req, res) => {
    try {
        const { contract, billingMonth } = await loadBillableContract(req);
        const dueDate = String(req.body.due_date || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(dueDate))) {
            return res.status(400).json({ message: 'Vui lòng chọn hạn thanh toán.' });
        }
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
        if (dueDate < today) {
            return res.status(400).json({ message: 'Hạn thanh toán không được ở trong quá khứ.' });
        }

        const invoice = await Bill.buildInvoice(contract, { ...req.body, billing_month: billingMonth });
        if (invoice.errors.length) {
            return res.status(400).json({ message: invoice.errors[0] });
        }
        const [year, month] = billingMonth.split('-');
        if (invoice.existing_bill_id) {
            return res.status(409).json({ message: `Hợp đồng này đã có hóa đơn tháng ${month}/${year}.` });
        }

        const billId = await Bill.createInvoice({
            contract_id: contract.contract_id,
            room_id: contract.room_id,
            due_date: dueDate,
            invoice,
            landlordId: getUserId(req.user)
        });

        // The invoice is already saved, so a failed notification must not fail the request.
        try {
            await Notification.create(
                contract.tenant_id,
                `Hóa đơn tháng ${month}/${year}`,
                `Phòng ${contract.room_number}: tổng ${invoice.total.toLocaleString('vi-VN')} đ, hạn thanh toán ${dueDate.split('-').reverse().join('/')}.`,
                'bill'
            );
        } catch (notifyError) {
            console.error('[Bill] Could not notify tenant:', notifyError.message);
        }

        res.status(201).json({
            success: true,
            billId,
            total: invoice.total,
            message: 'Đã gửi hóa đơn cho người thuê'
        });
    } catch (error) {
        res.status(error.status || 500).json({ message: error.message });
    }
};

module.exports = exports;
