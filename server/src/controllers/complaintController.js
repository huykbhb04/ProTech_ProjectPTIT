const db = require('../config/database');
const Notification = require('../models/notificationModel');
const reputation = require('../services/reputationService');

// Lý do khiếu nại chủ trọ: mã lưu trong DB -> nhãn hiển thị.
const REASONS = {
    facility_quality: 'Cơ sở vật chất và chất lượng phòng',
    rent_costs: 'Tiền thuê, điện nước và chi phí',
    deposit_contract: 'Tiền đặt cọc và hợp đồng',
    security_privacy: 'An ninh và quyền riêng tư',
    hygiene_environment: 'Vệ sinh và môi trường sống',
    management_service: 'Dịch vụ và trách nhiệm quản lý',
    fire_safety: 'An toàn và phòng cháy chữa cháy',
    order_conduct: 'Trật tự và sinh hoạt',
};

// Mức độ nghiêm trọng -> số điểm uy tín của chủ trọ bị trừ khi khiếu nại được duyệt.
const SEVERITIES = {
    minor: { label: 'Nhẹ', points: 5 },
    moderate: { label: 'Trung bình', points: 10 },
    serious: { label: 'Nghiêm trọng', points: 20 },
    critical: { label: 'Rất nghiêm trọng', points: 30 },
};

const MAX_EVIDENCE = 5;
const MAX_PER_DAY = 3;
const MAX_DESCRIPTION = 2000;

const parseEvidence = (value) => {
    if (!value) return [];
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const isHttpUrl = (value) => {
    try {
        const url = new URL(String(value));
        return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
        return false;
    }
};

// ----- Người thuê -----
exports.submitComplaint = async (req, res) => {
    try {
        const tenantId = req.user.user_id || req.user.userId;
        if (req.user.role !== 'tenant') {
            return res.status(403).json({ message: 'Chỉ người thuê mới gửi được khiếu nại chủ trọ.' });
        }

        const reason = String(req.body.reason || '');
        if (!REASONS[reason]) return res.status(400).json({ message: 'Vui lòng chọn lý do khiếu nại.' });

        const description = String(req.body.description || '').trim();
        if (description.length > MAX_DESCRIPTION) {
            return res.status(400).json({ message: `Mô tả tối đa ${MAX_DESCRIPTION} ký tự.` });
        }

        const evidence = Array.isArray(req.body.evidence_urls) ? req.body.evidence_urls : [];
        if (evidence.length > MAX_EVIDENCE) {
            return res.status(400).json({ message: `Chỉ đính kèm tối đa ${MAX_EVIDENCE} ảnh bằng chứng.` });
        }
        if (!evidence.every(isHttpUrl)) {
            return res.status(400).json({ message: 'Ảnh bằng chứng không hợp lệ.' });
        }

        // Chủ trọ bị khiếu nại luôn lấy từ hợp đồng của chính người thuê, không nhận từ client.
        const params = [tenantId];
        let contractFilter = '';
        if (req.body.contract_id) {
            contractFilter = 'AND c.contract_id = ?';
            params.push(req.body.contract_id);
        }
        // Một số hợp đồng cũ chưa có contracts.landlord_id, nên lấy chủ trọ từ tòa nhà.
        const [contracts] = await db.execute(
            `SELECT c.contract_id, COALESCE(c.landlord_id, b.landlord_id) AS landlord_id
             FROM contracts c
             JOIN rooms r ON r.room_id = c.room_id
             JOIN buildings b ON b.building_id = r.building_id
             WHERE c.tenant_id = ? AND c.status = 'active' ${contractFilter}
             ORDER BY c.contract_id DESC LIMIT 1`,
            params
        );
        if (!contracts.length) {
            return res.status(400).json({ message: 'Bạn cần có hợp đồng thuê đang hiệu lực để khiếu nại chủ trọ.' });
        }

        const [[recent]] = await db.execute(
            'SELECT COUNT(*) AS total FROM landlord_complaints WHERE tenant_id = ? AND created_at >= (NOW() - INTERVAL 1 DAY)',
            [tenantId]
        );
        if (recent.total >= MAX_PER_DAY) {
            return res.status(429).json({ message: 'Bạn đã gửi quá nhiều khiếu nại hôm nay. Vui lòng thử lại vào ngày mai.' });
        }

        const [result] = await db.execute(
            `INSERT INTO landlord_complaints (tenant_id, landlord_id, contract_id, reason, description, evidence_urls)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [tenantId, contracts[0].landlord_id, contracts[0].contract_id, reason, description || null, evidence.length ? JSON.stringify(evidence) : null]
        );
        res.status(201).json({ message: 'Đã gửi khiếu nại. Quản trị viên sẽ xem xét và phản hồi bạn.', complaint_id: result.insertId });
    } catch (error) {
        console.error('submitComplaint error:', error);
        res.status(500).json({ message: 'Không gửi được khiếu nại. Vui lòng thử lại.' });
    }
};

// ----- Admin -----
exports.adminList = async (req, res) => {
    try {
        const [rows] = await db.execute(
            `SELECT lc.*, t.full_name AS tenant_name, t.phone_number AS tenant_phone,
                    l.full_name AS landlord_name, l.phone_number AS landlord_phone, l.reputation_score AS landlord_reputation,
                    r.room_number, b.name AS building_name
             FROM landlord_complaints lc
             JOIN users t ON t.user_id = lc.tenant_id
             JOIN users l ON l.user_id = lc.landlord_id
             LEFT JOIN contracts c ON c.contract_id = lc.contract_id
             LEFT JOIN rooms r ON r.room_id = c.room_id
             LEFT JOIN buildings b ON b.building_id = r.building_id
             ORDER BY lc.status = 'pending' DESC, lc.created_at DESC
             LIMIT 200`
        );
        res.json(rows.map((row) => ({ ...row, reason_label: REASONS[row.reason] || row.reason, severity_label: SEVERITIES[row.severity]?.label || null, evidence_urls: parseEvidence(row.evidence_urls) })));
    } catch (error) {
        console.error('adminList complaints error:', error);
        res.status(500).json({ message: 'Không tải được danh sách khiếu nại.' });
    }
};

exports.adminResolve = async (req, res) => {
    const status = req.body.status;
    if (!['resolved', 'dismissed'].includes(status)) {
        return res.status(400).json({ message: 'Trạng thái không hợp lệ.' });
    }
    // Duyệt khiếu nại đúng thì bắt buộc chọn mức độ để biết trừ bao nhiêu điểm.
    const severity = status === 'resolved' ? String(req.body.severity || '') : null;
    if (status === 'resolved' && !SEVERITIES[severity]) {
        return res.status(400).json({ message: 'Vui lòng chọn mức độ nghiêm trọng của vi phạm.' });
    }
    const adminNotes = String(req.body.admin_notes || '').trim().slice(0, 2000);

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [[complaint]] = await connection.execute(
            "SELECT tenant_id, landlord_id, reason FROM landlord_complaints WHERE complaint_id = ? AND status = 'pending' FOR UPDATE",
            [req.params.id]
        );
        if (!complaint) {
            await connection.rollback();
            return res.status(409).json({ message: 'Khiếu nại không tồn tại hoặc đã được xử lý.' });
        }

        // Điểm không xuống dưới 0, nên số điểm thực trừ có thể nhỏ hơn mức đã chọn.
        let applied = 0;
        let scoreAfter = null;
        if (status === 'resolved') {
            const result = await reputation.applyChange(complaint.landlord_id, -SEVERITIES[severity].points, {
                connection,
                source: 'complaint',
                reason: `Khiếu nại "${REASONS[complaint.reason] || complaint.reason}" được duyệt (mức ${SEVERITIES[severity].label.toLowerCase()})`,
                refId: Number(req.params.id),
                adminId: req.user.user_id || req.user.userId,
            });
            applied = -result.applied;
            scoreAfter = result.scoreAfter;
        }

        await connection.execute(
            `UPDATE landlord_complaints
             SET status = ?, severity = ?, penalty_points = ?, admin_notes = ?, resolved_at = NOW()
             WHERE complaint_id = ?`,
            [status, severity, applied, adminNotes || null, req.params.id]
        );
        await connection.commit();

        const reasonLabel = REASONS[complaint.reason] || complaint.reason;
        const noteText = adminNotes ? ` Ghi chú của quản trị viên: ${adminNotes}` : '';
        await Notification.create(
            complaint.tenant_id,
            'Phản hồi khiếu nại chủ trọ',
            `Khiếu nại "${reasonLabel}" của bạn ${status === 'resolved' ? 'đã được xác nhận và xử lý' : 'không được chấp nhận'}.${noteText}`,
            'alert'
        ).catch((err) => console.error('Notify tenant failed:', err.message));
        if (status === 'resolved') {
            await Notification.create(
                complaint.landlord_id,
                'Điểm uy tín bị trừ do khiếu nại',
                `Một khiếu nại "${reasonLabel}" về bạn đã được xác nhận (mức ${SEVERITIES[severity].label.toLowerCase()}). Điểm uy tín bị trừ ${applied} điểm, còn ${scoreAfter}/100.${noteText}`,
                'alert'
            ).catch((err) => console.error('Notify landlord failed:', err.message));
        }

        res.json({ message: status === 'resolved' ? `Đã duyệt khiếu nại, trừ ${applied} điểm uy tín của chủ trọ.` : 'Đã từ chối khiếu nại.', penalty_points: applied });
    } catch (error) {
        await connection.rollback().catch(() => {});
        console.error('adminResolve complaint error:', error);
        res.status(500).json({ message: 'Không cập nhật được khiếu nại.' });
    } finally {
        connection.release();
    }
};

exports.REASONS = REASONS;
exports.SEVERITIES = SEVERITIES;
