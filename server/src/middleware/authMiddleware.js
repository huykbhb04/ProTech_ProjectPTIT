const jwt = require('jsonwebtoken');
const User = require('../models/userModel');

const protect = async (req, res, next) => {
    let token = req.header('Authorization')?.replace('Bearer ', '');

    if (!token) {
        return res.status(401).json({ message: 'No token, authorization denied' });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret');
        req.user = decoded; // { userId, user_id, role, ... }

        // Normalize IDs to ensure consistency
        if (!req.user.user_id && req.user.userId) req.user.user_id = req.user.userId;
        if (!req.user.userId && req.user.user_id) req.user.userId = req.user.user_id;
    } catch (error) {
        console.error('[JWT Verification Error]:', error.message);
        return res.status(401).json({ message: 'Token is not valid' });
    }

    // Re-check the account status on every request so an admin blocking a
    // user takes effect immediately, instead of waiting for the JWT to expire.
    try {
        const user = await User.findById(req.user.user_id);
        if (!user) {
            return res.status(401).json({ message: 'Token is not valid' });
        }
        if (user.status === 'blocked') {
            return res.status(403).json({ message: 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Admin.' });
        }
    } catch (error) {
        // DB hiccup on the status check shouldn't take down every authenticated
        // request; fall through and let the request proceed.
        console.error('[Account status check error]:', error.message);
    }

    next();
};

const landlordOnly = (req, res, next) => {
    if (req.user && req.user.role === 'landlord') {
        next();
    } else {
        res.status(403).json({ message: 'Access denied: Landlord only' });
    }
};

const adminOnly = (req, res, next) => {
    if (req.user && req.user.role === 'admin') {
        next();
    } else {
        res.status(403).json({ message: 'Access denied: Admin only' });
    }
};

module.exports = {
    protect,
    landlordOnly,
    adminOnly
};
