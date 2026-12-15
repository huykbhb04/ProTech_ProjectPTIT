const Booking = require('../models/bookingModel');
const { atVietnamTime } = require('../utils/vietnamTime');
const Notification = require('../models/notificationModel');
const Property = require('../models/propertyModel');
const db = require('../config/database');
const { getUserId } = require('../middleware/ownershipMiddleware');

const parseConfirmLog = (value) => {
    if (!value) return null;
    try {
        return JSON.parse(value);
    } catch (_) {
        return value;
    }
};

exports.createBooking = async (req, res) => {
    try {
        const { roomId, bookingDate, bookingTime, leadPersonName, leadPersonPhone, note } = req.body;
        const tenantId = getUserId(req.user);
        const room = await Property.getRoomById(roomId);
        if (!room) return res.status(404).json({ message: 'Không tìm thấy phòng.' });
        if (room.status !== 'available') {
            return res.status(400).json({ message: 'Phòng hiện không còn sẵn sàng để đặt lịch.' });
        }
        const listing = await require('../models/listingModel').getByRoomId(roomId);
        if (!listing || listing.status !== 'active' || (listing.expires_at && new Date(listing.expires_at) <= new Date())) {
            return res.status(400).json({ message: 'Tin đăng phòng không còn hoạt động.' });
        }
        if (!bookingDate || !bookingTime) {
            return res.status(400).json({ message: 'Vui lòng chọn đầy đủ ngày và giờ đặt lịch.' });
        }

        const selectedAt = atVietnamTime(bookingDate, bookingTime);
        const minAllowedAt = new Date(Date.now() + 60 * 60 * 1000);

        if (Number.isNaN(selectedAt.getTime())) {
            return res.status(400).json({ message: 'Ngày hoặc giờ đặt lịch không hợp lệ.' });
        }

        if (selectedAt < minAllowedAt) {
            return res.status(400).json({ message: 'Vui lòng chọn lịch hẹn cách thời điểm hiện tại ít nhất 1 tiếng.' });
        }

        // 1. Check for time conflicts (+/- 15 minutes)
        const hasConflict = await Booking.checkConflict(tenantId, bookingDate, bookingTime);
        if (hasConflict) {
            return res.status(400).json({
                message: 'Bạn đã có một lịch hẹn khác trong vòng 15 phút quanh khoảng thời gian này. Vui lòng chọn giờ khác.'
            });
        }

        // Prevent duplicate active booking for the same room.
        if (await Booking.hasExistingBooking(tenantId, roomId)) {
            return res.status(400).json({ message: 'Bạn đã có lịch hẹn đang chờ hoặc đã xác nhận cho phòng này.' });
        }

        // 2. No deposits for bookings anymore
        const depositAmount = 0;
        const commissionRate = 0;
        const commissionAmount = 0;

        const bookingId = await Booking.create({
            roomId,
            tenantId,
            bookingDate,
            bookingTime,
            type: 'viewing',
            depositAmount,
            commissionRate,
            commissionAmount,
            leadPersonName: leadPersonName ? String(leadPersonName).trim().slice(0, 100) : null,
            leadPersonPhone: leadPersonPhone ? String(leadPersonPhone).trim().slice(0, 15) : null,
            tenantNote: note ? String(note).trim().slice(0, 1000) : null
        });

        // 3. Notify landlord
        const building = await Property.getBuildingById(room.building_id);
        if (building) {
                await Notification.create(
                    building.landlord_id,
                    'Yêu cầu đặt lịch xem phòng mới',
                    `Người thuê ${req.user.full_name} đã đặt lịch xem phòng ${room.room_number} tại ${building.name} vào ngày ${bookingDate} lúc ${bookingTime}.`,
                    'booking'
                );
        }

        res.status(201).json({
            success: true,
            bookingId,
            depositAmount: 0,
            message: 'Đặt lịch xem phòng thành công. Vui lòng chờ chủ trọ xác nhận lịch hẹn.'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.createByLandlord = async (req, res) => {
    try {
        const landlordId = getUserId(req.user);
        const { roomId, tenantId, bookingDate, bookingTime } = req.body;
        if (!roomId || !tenantId || !bookingDate || !bookingTime) {
            return res.status(400).json({ message: 'Thiếu thông tin phòng, người thuê, ngày hoặc giờ hẹn.' });
        }
        const room = await Property.getRoomById(roomId);
        if (!room) return res.status(404).json({ message: 'Không tìm thấy phòng.' });
        const building = await Property.getBuildingById(room.building_id);
        if (!building || Number(building.landlord_id) !== Number(landlordId)) {
            return res.status(403).json({ message: 'Phòng này không thuộc quyền quản lý của bạn.' });
        }
        const tenant = await db.execute("SELECT user_id, full_name FROM users WHERE user_id = ? AND role = 'tenant' LIMIT 1", [tenantId]);
        if (!tenant[0][0]) return res.status(404).json({ message: 'Không tìm thấy người thuê.' });
        if (await Booking.hasExistingBooking(tenantId, roomId)) {
            return res.status(400).json({ message: 'Người thuê đã có lịch hẹn đang chờ hoặc đã xác nhận cho phòng này.' });
        }

        const bookingId = await Booking.create({ roomId, tenantId, bookingDate, bookingTime, type: 'viewing' });
        await Booking.updateStatus(bookingId, 'confirmed');

        await Notification.create(
            tenantId,
            'Lịch hẹn xem phòng mới',
            `Chủ trọ đã tạo lịch hẹn xem phòng ${room.room_number} tại ${building.name} vào ngày ${bookingDate} lúc ${bookingTime}.`,
            'booking'
        );

        res.status(201).json({ success: true, bookingId });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getLandlordBookings = async (req, res) => {
    try {
        const bookings = await Booking.getByLandlord(req.user.user_id);
        res.json(bookings);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getTenantBookings = async (req, res) => {
    try {
        const bookings = await Booking.getByTenant(req.user.user_id);
        res.json(bookings);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.checkUserRoomStatus = async (req, res) => {
    try {
        const { roomId } = req.params;
        const tenantId = req.user.user_id;

        const hasBooking = await Booking.hasExistingBooking(tenantId, roomId);
        res.json({ hasBooking });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.confirmBooking = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const { id } = req.params;
        const { leadPersonName, leadPersonPhone, landlordNotes } = req.body;

        const booking = await Booking.findById(id);
        if (!booking) {
            connection.release();
            return res.status(404).json({ message: 'Không tìm thấy thông tin đặt lịch.' });
        }

        if (booking.landlord_id !== getUserId(req.user)) {
            connection.release();
            return res.status(403).json({ message: 'Bạn không có quyền xác nhận lịch hẹn này.' });
        }
        if (booking.status !== 'pending') {
            connection.release();
            return res.status(400).json({ message: 'Chỉ lịch hẹn đang chờ mới có thể xác nhận.' });
        }

        const confirmLog = JSON.stringify({
            action: 'confirmed',
            confirmedBy: req.user.user_id,
            confirmedAt: new Date().toISOString(),
            leadPersonName,
            leadPersonPhone,
            landlordNotes,
            previousStatus: booking.status,
        });

        await connection.beginTransaction();

        await connection.execute(
            `UPDATE bookings 
             SET status = 'confirmed', lead_person_name = ?, lead_person_phone = ?, landlord_notes = ?, confirm_log = ?
             WHERE booking_id = ?`,
            [leadPersonName || null, leadPersonPhone || null, landlordNotes || null, confirmLog, id]
        );

        const msg = booking.type === 'reservation' 
            ? `Yêu cầu đặt cọc phòng ${booking.room_number} của bạn đã được chấp nhận. Vui lòng tiến hành thanh toán tiền cọc để giữ chỗ.`
            : `Lịch xem phòng ${booking.room_number} tại ${booking.building_name} của bạn đã được xác nhận. Người dẫn xem: ${leadPersonName} (${leadPersonPhone}). Ngày: ${booking.booking_date} lúc ${booking.booking_time}.`;

        await Notification.create(
            booking.tenant_id,
            'Xác nhận từ Chủ trọ',
            msg,
            'booking'
        );

        await connection.commit();
        connection.release();

        res.json({
            success: true,
            message: 'Xác nhận thành công.'
        });
    } catch (error) {
        try {
            await connection.rollback();
        } catch (_) {}
        connection.release();
        res.status(500).json({ message: error.message });
    }
};

exports.completeBooking = async (req, res) => {
    try {
        const { id } = req.params;
        const landlordId = getUserId(req.user);
        const booking = await Booking.findById(id);
        if (!booking || booking.landlord_id !== landlordId) {
            return res.status(404).json({ message: 'Không tìm thấy lịch hẹn thuộc quyền quản lý của bạn.' });
        }
        if (booking.status !== 'confirmed') {
            return res.status(400).json({ message: 'Chỉ lịch hẹn đã xác nhận mới có thể hoàn thành.' });
        }
        const scheduledAt = atVietnamTime(booking.booking_date, booking.booking_time);
        if (!Number.isNaN(scheduledAt.getTime()) && scheduledAt > new Date()) {
            return res.status(400).json({ message: 'Chưa đến thời gian xem phòng.' });
        }
        if (!await Booking.updateStatusIfCurrent(id, 'completed', 'confirmed')) {
            return res.status(409).json({ message: 'Trạng thái lịch hẹn đã thay đổi. Vui lòng tải lại.' });
        }
        res.json({ success: true, message: 'Đã đánh dấu lịch hẹn hoàn thành.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.rejectBooking = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const { id } = req.params;
        const { reason } = req.body;
        const booking = await Booking.findById(id);

        if (!booking || booking.landlord_id !== getUserId(req.user)) {
            connection.release();
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }
        if (booking.status !== 'pending') {
            connection.release();
            return res.status(400).json({ message: 'Chỉ lịch hẹn đang chờ mới có thể từ chối.' });
        }

        const rejectLog = JSON.stringify({
            action: 'rejected',
            rejectedBy: req.user.user_id,
            rejectedAt: new Date().toISOString(),
            reason: reason || null,
            previousStatus: booking.status,
        });

        await connection.beginTransaction();
        await connection.execute('UPDATE bookings SET status = "rejected", confirm_log = ? WHERE booking_id = ?', [rejectLog, id]);

        await Notification.create(
            booking.tenant_id,
            'Lịch xem phòng bị từ chối',
            `Yêu cầu xem phòng ${booking.room_number} tại ${booking.building_name} của bạn đã bị từ chối${reason ? `: ${reason}` : '.'}`,
            'booking'
        );

        await connection.commit();
        connection.release();

        res.json({ success: true, message: 'Đã từ chối lịch hẹn.' });
    } catch (error) {
        try { await connection.rollback(); } catch (_) {}
        connection.release();
        res.status(500).json({ message: error.message });
    }
};

exports.cancelBooking = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const { id } = req.params;
        const tenantId = req.user.user_id;

        const booking = await Booking.findById(id);
        if (!booking) {
            connection.release();
            return res.status(404).json({ message: 'Không tìm thấy thông tin đặt lịch.' });
        }

        if (booking.tenant_id !== tenantId) {
            connection.release();
            return res.status(403).json({ message: 'Bạn không có quyền hủy lịch hẹn này.' });
        }

        if (booking.status !== 'pending' && booking.status !== 'confirmed') {
            connection.release();
            return res.status(400).json({ message: 'Không thể hủy lịch hẹn ở trạng thái hiện tại.' });
        }

        const cancelLog = JSON.stringify({
            action: 'cancelled',
            cancelledBy: tenantId,
            cancelledAt: new Date().toISOString(),
            previousStatus: booking.status,
        });

        await connection.beginTransaction();
        await connection.execute(
            'UPDATE bookings SET status = "cancelled", confirm_log = ? WHERE booking_id = ?',
            [cancelLog, id]
        );

        // Notify landlord
        await Notification.create(
            booking.landlord_id,
            'Lịch xem phòng bị hủy',
            `Khách hàng ${req.user.full_name} đã hủy lịch xem phòng ${booking.room_number} tại ${booking.building_name} (ngày ${booking.booking_date} lúc ${booking.booking_time}).`,
            'booking'
        );

        await connection.commit();
        connection.release();

        res.json({ success: true, message: 'Đã hủy lịch hẹn thành công.' });
    } catch (error) {
        try {
            await connection.rollback();
        } catch (_) {}
        connection.release();
        res.status(500).json({ message: error.message });
    }
};
