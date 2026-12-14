const Listing = require('../models/listingModel');
const { RADIUS_METERS, createNearbyFinder } = require('../utils/nearbyPlaces');

const findNearby = createNearbyFinder();

// Only the room id comes from the visitor; the position is read from the building.
exports.getNearbyPlaces = async (req, res) => {
    try {
        const listing = await Listing.getByRoomId(req.params.roomId);
        if (!listing) return res.status(404).json({ message: 'Không tìm thấy phòng.' });

        const lat = Number(listing.coordinates?.lat);
        const lng = Number(listing.coordinates?.lng);
        if (!lat || !lng) return res.status(404).json({ message: 'Phòng này chưa được ghim vị trí trên bản đồ.' });

        const { places, more } = await findNearby({ lat, lng });
        res.json({ center: { lat, lng }, radius: RADIUS_METERS, places, more });
    } catch (error) {
        console.error('[Nearby] lookup failed:', error.message);
        res.status(502).json({ message: 'Chưa lấy được tiện ích xung quanh. Vui lòng thử lại sau.' });
    }
};
