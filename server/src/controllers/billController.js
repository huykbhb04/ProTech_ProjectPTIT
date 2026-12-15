const Bill = require('../models/billModel');
const Contract = require('../models/contractModel');
const Notification = require('../models/notificationModel');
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

// Cash is handed to the landlord in person, so the invoices wait for them to confirm.
exports.payWithCash = async (req, res) => {
    try {
        const tenantId = getUserId(req.user);
        const requestedIds = req.body.bill_ids;
        // An empty list would mean "every unpaid bill" to the lookup below.
        if (!Array.isArray(requestedIds) || !requestedIds.length) {
            return res.status(400).json({ message: 'Vui lòng chọn hóa đơn cần thanh toán.' });
        }

        const payable = await Bill.getPayableBillsForTenant(tenantId, requestedIds);
        if (!payable.length) {
            return res.status(400).json({ message: 'Không có hóa đơn nào ở trạng thái chờ thanh toán.' });
        }

        const count = await Bill.submitCashPayment(tenantId, payable.map(b => b.bill_id), `CASH-${Date.now()}`);
        if (!count) {
            return res.status(409).json({ message: 'Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại.' });
        }

        // The request is already saved, so a failed notification must not fail it.
        for (const landlordId of new Set(payable.map(b => b.landlord_id))) {
            const bills = payable.filter(b => b.landlord_id === landlordId);
            const total = bills.reduce((sum, b) => sum + Number(b.total_amount || 0), 0);
            try {
                await Notification.create(
                    landlordId,
                    'Người thuê chọn trả tiền mặt',
                    `Phòng ${[...new Set(bills.map(b => b.room_number))].join(', ')}: ${total.toLocaleString('vi-VN')} đ. Hãy xác nhận sau khi bạn đã nhận tiền.`,
                    'bill'
                );
            } catch (notifyError) {
                console.error('[Bill] Could not notify landlord:', notifyError.message);
            }
        }

        res.json({
            success: true,
            count,
            message: 'Đã gửi yêu cầu thanh toán tiền mặt. Vui lòng chờ chủ trọ duyệt.'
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

exports.rejectCashPayment = async (req, res) => {
    try {
        const { id } = req.params;
        const bill = await getBillForLandlord(id, getUserId(req.user));
        if (!bill) return res.status(404).json({ message: 'Không tìm thấy hóa đơn hoặc bạn không có quyền thực hiện.' });
        if (bill.status !== 'pending_approval' || bill.payment_method !== 'cash') {
            return res.status(400).json({ message: 'Chỉ hóa đơn tiền mặt đang chờ duyệt mới có thể trả lại.' });
        }

        if (!await Bill.rejectCashPayment(id)) {
            return res.status(409).json({ message: 'Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại.' });
        }

        // The invoice is already back to unpaid, so a failed notification must not fail the request.
        try {
            const [year, month] = String(bill.billing_month).split('-');
            await Notification.create(
                bill.tenant_id,
                'Chủ trọ chưa nhận được tiền',
                `Hóa đơn phòng ${bill.room_number} tháng ${month}/${year} trở về chưa thanh toán. Vui lòng thanh toán lại.`,
                'bill'
            );
        } catch (notifyError) {
            console.error('[Bill] Could not notify tenant:', notifyError.message);
        }

        res.json({ success: true, message: 'Đã trả hóa đơn về chưa thanh toán' });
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

// ==================== Editing and Deleting ====================

const failWith = (status, message) => Object.assign(new Error(message), { status });

const monthLabel = (billingMonth) => {
    const [year, month] = String(billingMonth).split('-');
    return `${month}/${year}`;
};

// The landlord's own unpaid invoice, its contract, and the invoice recalculated from the request.
const loadEditableBill = async (req) => {
    const landlordId = getUserId(req.user);
    const bill = await getBillForLandlord(req.params.id, landlordId);
    if (!bill) throw failWith(404, 'Không tìm thấy hóa đơn hoặc bạn không có quyền thực hiện.');
    if (!Bill.EDITABLE_STATUSES.includes(bill.status)) {
        throw failWith(409, bill.status === 'pending_approval'
            ? 'Người thuê đã báo thanh toán hóa đơn này. Hãy bấm "Chưa nhận được tiền" nếu chưa nhận, rồi mới sửa hoặc xóa.'
            : 'Hóa đơn đã hoàn tất thanh toán nên không thể sửa hoặc xóa.');
    }
    const contract = await Contract.getById(bill.contract_id);
    if (!contract) throw failWith(404, 'Không tìm thấy hợp đồng của hóa đơn này.');

    const billingMonth = String(bill.billing_month).slice(0, 10);
    const invoice = await Bill.buildInvoice(contract, { ...req.body, billing_month: billingMonth }, bill.bill_id);
    // Service fees stay as they were issued, even if the contract has changed since.
    invoice.service_fees = Bill.normalizeServiceFees(bill.service_fees);
    invoice.service_total = Object.values(invoice.service_fees).reduce((sum, fee) => sum + fee, 0);
    invoice.total = invoice.errors.length ? null : invoice.room_rent + invoice.electricity.amount + invoice.water.amount + invoice.service_total;
    return { bill, invoice, billingMonth };
};

exports.previewBillEdit = async (req, res) => {
    try {
        res.json((await loadEditableBill(req)).invoice);
    } catch (error) {
        res.status(error.status || 500).json({ message: error.message });
    }
};

exports.updateBill = async (req, res) => {
    try {
        const { bill, invoice, billingMonth } = await loadEditableBill(req);
        if (invoice.errors.length) return res.status(400).json({ message: invoice.errors[0] });

        const dueDate = String(req.body.due_date || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(dueDate))) {
            return res.status(400).json({ message: 'Vui lòng chọn hạn thanh toán.' });
        }
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
        if (dueDate !== String(bill.due_date).slice(0, 10) && dueDate < today) {
            return res.status(400).json({ message: 'Hạn thanh toán không được ở trong quá khứ.' });
        }

        const metersChanged = invoice.electricity.new !== Number(bill.electricity_new)
            || invoice.water.new !== Number(bill.water_new)
            || invoice.electricity.old !== Number(bill.electricity_old)
            || invoice.water.old !== Number(bill.water_old);
        if (metersChanged && await Bill.hasLaterBill(bill.contract_id, billingMonth)) {
            return res.status(409).json({ message: 'Đã có hóa đơn của kỳ sau nên không thể đổi chỉ số điện nước. Bạn vẫn sửa được tiền phòng và hạn thanh toán.' });
        }

        if (!await Bill.updateInvoice(bill.bill_id, { due_date: dueDate, invoice })) {
            return res.status(409).json({ message: 'Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại.' });
        }
        await Bill.expirePaymentIntents(bill.tenant_id, bill.bill_id);

        // The invoice is already saved, so a failed notification must not fail the request.
        try {
            await Notification.create(
                bill.tenant_id,
                `Hóa đơn tháng ${monthLabel(billingMonth)} đã được cập nhật`,
                `Phòng ${bill.room_number}: tổng mới ${invoice.total.toLocaleString('vi-VN')} đ, hạn thanh toán ${dueDate.split('-').reverse().join('/')}.`,
                'bill'
            );
        } catch (notifyError) {
            console.error('[Bill] Could not notify tenant:', notifyError.message);
        }

        res.json({ success: true, total: invoice.total, message: 'Đã cập nhật hóa đơn' });
    } catch (error) {
        res.status(error.status || 500).json({ message: error.message });
    }
};

exports.deleteBill = async (req, res) => {
    try {
        const landlordId = getUserId(req.user);
        const bill = await getBillForLandlord(req.params.id, landlordId);
        if (!bill) return res.status(404).json({ message: 'Không tìm thấy hóa đơn hoặc bạn không có quyền thực hiện.' });
        if (!Bill.EDITABLE_STATUSES.includes(bill.status)) {
            return res.status(409).json({
                message: bill.status === 'pending_approval'
                    ? 'Người thuê đã báo thanh toán hóa đơn này. Hãy bấm "Chưa nhận được tiền" nếu chưa nhận, rồi mới sửa hoặc xóa.'
                    : 'Hóa đơn đã hoàn tất thanh toán nên không thể sửa hoặc xóa.'
            });
        }

        await Bill.expirePaymentIntents(bill.tenant_id, bill.bill_id);
        if (!await Bill.deleteUnpaid(bill.bill_id)) {
            return res.status(409).json({ message: 'Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại.' });
        }

        try {
            await Notification.create(
                bill.tenant_id,
                `Hóa đơn tháng ${monthLabel(bill.billing_month)} đã được hủy`,
                `Chủ trọ đã xóa hóa đơn phòng ${bill.room_number} tháng ${monthLabel(bill.billing_month)}. Bạn không cần thanh toán hóa đơn này.`,
                'bill'
            );
        } catch (notifyError) {
            console.error('[Bill] Could not notify tenant:', notifyError.message);
        }

        res.json({ success: true, message: 'Đã xóa hóa đơn' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = exports;
