const Listing = require('../models/listingModel');
const db = require('../config/database');
const { listingPrices } = require('../utils/contractPrices');
const { getUserId, getRoomForLandlord, getListingForLandlord } = require('../middleware/ownershipMiddleware');

exports.createListing = async (req, res) => {
    try {
        const { room_id, title, description } = req.body;
        const landlordId = getUserId(req.user);
        const room = await getRoomForLandlord(room_id, landlordId);
        if (!room) {
            return res.status(404).json({ message: 'Không tìm thấy phòng hoặc bạn không có quyền đăng tin cho phòng này.' });
        }
        if (room.status !== 'available') {
            return res.status(400).json({ message: 'Chỉ phòng đang trống mới được đăng tin.' });
        }

        // 1. Check if the room already has an active listing
        const [activeRoomListings] = await db.query(
            "SELECT * FROM room_listings WHERE room_id = ? AND status = 'active'",
            [room_id]
        );
        if (activeRoomListings.length > 0) {
            return res.status(400).json({
                message: 'Phòng trọ này đã có tin đăng đang hoạt động! Bạn không thể đăng tin trùng lặp. Vui lòng cập nhật hoặc tắt tin đăng cũ.'
            });
        }

        // 2. Check if the landlord already has a listing with highly similar content
        const [roomRows] = await db.query(
            "SELECT building_id FROM rooms WHERE room_id = ?",
            [room_id]
        );
        if (roomRows.length > 0) {
            const buildingId = roomRows[0].building_id;
            const [buildingRows] = await db.query(
                "SELECT landlord_id FROM buildings WHERE building_id = ?",
                [buildingId]
            );
            if (buildingRows.length > 0) {
                const landlordId = buildingRows[0].landlord_id;

                // Check reputation score restriction
                const [landlordUser] = await db.query(
                    "SELECT reputation_score FROM users WHERE user_id = ?",
                    [landlordId]
                );
                if (landlordUser[0] && landlordUser[0].reputation_score < 50) {
                    return res.status(403).json({
                        message: 'Tài khoản của bạn bị hạn chế đăng tin mới do điểm uy tín quá thấp (dưới 50). Vui lòng liên hệ Admin để cải thiện.'
                    });
                }

                // Check for similar active listings from this landlord
                const [landlordListings] = await db.query(`
                    SELECT rl.title, rl.description 
                    FROM room_listings rl
                    JOIN rooms r ON rl.room_id = r.room_id
                    JOIN buildings b ON r.building_id = b.building_id
                    WHERE b.landlord_id = ? AND rl.status = 'active'
                `, [landlordId]);

                const newTitle = (title || '').trim().toLowerCase();

                for (const item of landlordListings) {
                    const existingTitle = (item.title || '').trim().toLowerCase();

                    // If title is identical or highly overlapping, reject as duplicate
                    if (existingTitle === newTitle || (newTitle.includes(existingTitle) && newTitle.length - existingTitle.length < 10) || (existingTitle.includes(newTitle) && existingTitle.length - newTitle.length < 10)) {
                        return res.status(400).json({
                            message: 'Hệ thống phát hiện bạn đang đăng lại tin trọ trùng lặp nội dung với một tin đăng khác đang hoạt động. Vui lòng chỉnh sửa tin cũ hoặc đổi tiêu đề mới.'
                        });
                    }
                }
            }
        }

        const listingId = await Listing.create({ ...req.body, ...listingPrices(room), package_id: null, expires_at: null });
        res.status(201).json({ message: 'Listing created successfully', listingId });
    } catch (error) {
        console.error('Error creating listing:', error);
        res.status(500).json({ message: 'Server error creating listing', error: error.message });
    }
};

exports.getActiveListings = async (req, res) => {
    try {
        const listings = await Listing.getAllActive();
        res.json(listings);
    } catch (error) {
        console.error('Error fetching active listings:', error);
        res.status(500).json({ message: 'Server error fetching listings', error: error.message });
    }
};

exports.getLandlordListings = async (req, res) => {
    try {
        const userId = getUserId(req.user);
        const listings = await Listing.getByLandlord(userId);
        res.json(listings);
    } catch (error) {
        console.error('Error fetching landlord listings:', error);
        res.status(500).json({ message: 'Server error fetching landlord listings', error: error.message });
    }
};

exports.getLandlordListingsPaginated = async (req, res) => {
    try {
        const { page = 1, limit = 10, status = '', search = '' } = req.query;
        const userId = getUserId(req.user);
        const result = await Listing.getByLandlordPaginated(userId, {
            page: parseInt(page),
            limit: Math.min(50, parseInt(limit)),
            status,
            search
        });
        res.json(result);
    } catch (error) {
        console.error('Error fetching paginated landlord listings:', error);
        res.status(500).json({ message: 'Lỗi tải danh sách tin đăng', error: error.message });
    }
};

exports.updateListing = async (req, res) => {
    try {
        const landlordId = getUserId(req.user);
        const listing = await getListingForLandlord(req.params.id, landlordId);
        if (!listing) return res.status(404).json({ message: 'Không tìm thấy tin đăng' });
        if (req.body.room_id !== undefined && Number(req.body.room_id) !== Number(listing.room_id)) {
            return res.status(400).json({ message: 'Không được chuyển tin đăng sang phòng khác' });
        }
        if (['hidden', 'locked'].includes(listing.status)) {
            return res.status(403).json({ message: 'Tin đang bị kiểm duyệt. Vui lòng gửi khiếu nại thay vì tự mở lại.' });
        }
        if (req.body.status !== undefined && !['active', 'paused', 'closed'].includes(req.body.status)) {
            return res.status(400).json({ message: 'Trạng thái tin đăng không hợp lệ.' });
        }
        const protectedFields = ['package_id', 'expires_at', 'premium_service_id', 'premium_until', 'status_reason'];
        if (protectedFields.some(field => req.body[field] !== undefined && String(req.body[field] ?? '') !== String(listing[field] ?? ''))) {
            return res.status(403).json({ message: 'Thời hạn và dịch vụ tin đăng chỉ được thay đổi qua luồng thanh toán hoặc kiểm duyệt.' });
        }
        if (req.body.status === 'active') {
            const room = await getRoomForLandlord(listing.room_id, landlordId);
            if (!room || room.status !== 'available' || !listing.expires_at || new Date(listing.expires_at) <= new Date()) {
                return res.status(400).json({ message: 'Phòng không trống hoặc tin chưa có thời hạn hợp lệ. Vui lòng gia hạn trước khi mở tin.' });
            }
        }
        const updates = { ...req.body, ...listingPrices(await getRoomForLandlord(listing.room_id, landlordId)) };
        for (const field of protectedFields) delete updates[field];
        await Listing.update(req.params.id, updates);
        res.json({ message: 'Listing updated successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error updating listing' });
    }
};

exports.deleteListing = async (req, res) => {
    try {
        const landlordId = getUserId(req.user);
        const listing = await getListingForLandlord(req.params.id, landlordId);
        if (!listing) return res.status(404).json({ message: 'Không tìm thấy tin đăng' });
        // Keep listing history for analytics and reports; archive it instead of deleting it.
        await Listing.update(req.params.id, { status: 'closed', status_reason: 'Đã đóng bởi chủ trọ' });
        res.json({ message: 'Listing closed successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error deleting listing' });
    }
};

// Online state lives in Realtime Database. The room page must still load when Firebase
// is off or slow, so give up after a moment and report it as unknown.
const readPresence = async (userId) => {
    let timer;
    try {
        // Loaded here so that only the room page depends on Firebase.
        const firebaseService = require('../services/firebaseService');
        return await Promise.race([
            firebaseService.getUserPresence(userId),
            new Promise(resolve => { timer = setTimeout(resolve, 1500, null); })
        ]);
    } catch (error) {
        console.warn('[Listing] presence unavailable:', error.message);
        return null;
    } finally {
        clearTimeout(timer);
    }
};

exports.getListingByRoom = async (req, res) => {
    try {
        const listing = await Listing.getByRoomId(req.params.roomId);
        if (listing) {
            const [profile, presence] = await Promise.all([
                Listing.getLandlordProfile(listing.landlord_id),
                readPresence(listing.landlord_id)
            ]);
            listing.landlord_profile = profile && { ...profile, presence };
        }
        res.json(listing);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error fetching listing' });
    }
};

exports.incrementView = async (req, res) => {
    try {
        await Listing.incrementView(req.params.id);
        res.json({ message: 'View incremented' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error incrementing view' });
    }
};
