const Statistics = require('../models/statisticsModel');
const { getUserId } = require('../middleware/ownershipMiddleware');

exports.getOverviewStats = async (req, res) => {
    try {
        const landlordId = getUserId(req.user);
        const stats = await Statistics.getLandlordOverview(landlordId);
        res.json(stats);
    } catch (error) {
        console.error('Error fetching statistics:', error);
        res.status(500).json({ message: 'Error fetching statistics', error: error.message });
    }
};
