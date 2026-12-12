const Bill = require('../models/billModel');
const Contract = require('../models/contractModel');
const cloudinary = require('../config/cloudinary');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const { getUserId, getBillForLandlord, getBillForTenant, getRoomForLandlord } = require('../middleware/ownershipMiddleware');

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
        const payable = await Bill.getPayableBillsForTenant(tenantId);
        if (!payable.length) {
            return res.status(400).json({ message: 'Không có hóa đơn nào cần thanh toán.' });
        }

        const totalAmount = payable.reduce((sum, b) => sum + parseFloat(b.total_amount || 0), 0);
        const first = payable[0];
        const refCode = payable.length === 1
            ? `PHONG${first.room_number} HD${first.bill_id}`
            : `PHONG${first.room_number} THANHTOAN${payable.length}HD`;

        const bankConfigured = Boolean(first.bank_account_number);
        const qrUrl = bankConfigured
            ? `https://img.vietqr.io/image/970415-${first.bank_account_number}-compact.png?amount=${Math.round(totalAmount)}&addInfo=${encodeURIComponent(refCode)}&accountName=${encodeURIComponent(first.bank_account_name || '')}`
            : null;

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

exports.uploadMeterReading = async (req, res) => {
    try {
        const { id } = req.params; // bill_id
        const { type, reading_value } = req.body; // 'electricity' or 'water', manual value
        const file = req.file;

        if (!file) {
            return res.status(400).json({ message: 'Vui lòng upload ảnh đồng hồ để làm bằng chứng' });
        }

        const bill = await getBillForTenant(id, getUserId(req.user));
        if (!bill) {
            return res.status(404).json({ message: 'Không tìm thấy hóa đơn hoặc bạn không có quyền cập nhật.' });
        }
        if (['paid', 'cancelled'].includes(bill.status)) {
            return res.status(400).json({ message: 'Hóa đơn đã kết thúc và không thể cập nhật chỉ số.' });
        }

        // file.path = Cloudinary URL (https://...) when using multer-cloudinary
        const cloudinaryUrl = file.path;

        let reading = parseFloat(reading_value);
        let confidence = 1.0; // Manual input is 100% confident
        let isManual = true;

        // If no manual reading provided, try AI OCR (fallback)
        if (isNaN(reading)) {
            isManual = false;
            try {
                // BUG FIX #6: file.path is a Cloudinary URL, not a local path.
                // Download the image from Cloudinary into a buffer, then send to AI service.
                const axiosLib = require('axios');
                const imageResponse = await axiosLib.get(cloudinaryUrl, { responseType: 'arraybuffer' });
                const imageBuffer = Buffer.from(imageResponse.data);

                const formData = new FormData();
                const { Blob } = require('buffer');
                formData.append('file', new Blob([imageBuffer], { type: file.mimetype || 'image/jpeg' }), file.originalname || 'meter.jpg');

                const aiResponse = await axiosLib.post('http://localhost:8000/ocr/meter', formData, {
                    headers: formData.getHeaders ? formData.getHeaders() : { 'Content-Type': 'multipart/form-data' }
                });
                reading = aiResponse.data.reading;
                confidence = aiResponse.data.confidence;
            } catch (aiError) {
                console.error('AI service error:', aiError.message);
                return res.status(503).json({
                    message: 'Dịch vụ AI OCR tạm thời không khả dụng. Vui lòng nhập số thủ công.',
                    imageUrl: cloudinaryUrl
                });
            }
        }

        if (!['electricity', 'water'].includes(type) || !Number.isFinite(Number(reading)) || Number(reading) < 0) {
            return res.status(400).json({ message: 'Loại hoặc chỉ số công tơ không hợp lệ.' });
        }

        // Update bill with meter reading
        await Bill.updateMeterReading(id, type, reading, cloudinaryUrl, confidence);

        // Recalculate total if both readings are available
        const updatedBill = await Bill.getById(id);
        if (updatedBill.electricity_new !== null && updatedBill.water_new !== null) {
            await Bill.calculateTotalAmount(id);
        }

        res.json({
            success: true,
            reading,
            confidence,
            imageUrl: cloudinaryUrl,
            autoApprove: true,
            isManual,
            message: 'Đã cập nhật chỉ số thành công'
        });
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

exports.confirmBill = async (req, res) => {
    try {
        const { id } = req.params;
        const landlordId = getUserId(req.user);

        const bill = await getBillForLandlord(id, landlordId);
        if (!bill) {
            return res.status(404).json({ message: 'Không tìm thấy hóa đơn hoặc bạn không có quyền thực hiện.' });
        }
        if (!['pending', 'overdue'].includes(bill.status)) {
            return res.status(400).json({ message: 'Chỉ hóa đơn đang chờ mới có thể xác nhận.' });
        }

        if (!await Bill.confirmBill(id, landlordId)) {
            return res.status(409).json({ message: 'Trạng thái hóa đơn đã thay đổi. Vui lòng tải lại.' });
        }

        res.json({
            success: true,
            message: 'Đã xác nhận hóa đơn'
        });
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

        // Generate VietQR using API.vietqr.io
        const qrData = {
            accountNo: landlord[0].bank_account_number,
            accountName: landlord[0].bank_account_name,
            acqId: landlord[0].bank_code || '970415', // Default to Vietinbank
            amount: Math.round(bill.total_amount),
            addInfo: description,
            format: 'text',
            template: 'compact'
        };

        const qrUrl = `https://img.vietqr.io/image/${qrData.acqId}-${qrData.accountNo}-${qrData.template}.png?amount=${qrData.amount}&addInfo=${encodeURIComponent(qrData.addInfo)}&accountName=${encodeURIComponent(qrData.accountName)}`;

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

// ==================== Manual Operations ====================

exports.createBill = async (req, res) => {
    try {
        const { contract_id, room_id } = req.body;
        if (!contract_id || !room_id) {
            return res.status(400).json({ message: 'Thiếu contract_id hoặc room_id.' });
        }
        const landlordId = getUserId(req.user);
        const room = await getRoomForLandlord(room_id, landlordId);
        if (!room) return res.status(403).json({ message: 'Phòng không thuộc quyền quản lý của bạn.' });
        const contract = await Contract.getById(contract_id);
        if (!contract || Number(contract.room_id) !== Number(room_id) || contract.landlord_id !== landlordId) {
            return res.status(403).json({ message: 'Hợp đồng không thuộc phòng hoặc landlord hiện tại.' });
        }
        if (contract.status !== 'active') {
            return res.status(400).json({ message: 'Chỉ hợp đồng đang hoạt động mới được tạo hóa đơn.' });
        }
        const billData = { ...req.body, contract_id, room_id };
        const billId = await Bill.create(billData);

        res.status(201).json({
            success: true,
            billId,
            message: 'Đã tạo hóa đơn thành công'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = exports;
