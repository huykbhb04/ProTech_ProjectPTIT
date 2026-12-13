const User = require('../models/userModel');
const cloudinary = require('../config/cloudinary');

exports.getProfile = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        // Don't send password hash
        delete user.password_hash;
        res.json(user);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateProfile = async (req, res) => {
    try {
        const userId = req.user.user_id;
        // Email changes must go through requestEmailChange/confirmEmailChange (OTP-verified ownership of the new address).
        const { email, ...data } = req.body;

        const success = await User.updateProfile(userId, data);
        if (success) {
            const updatedUser = await User.findById(userId);
            delete updatedUser.password_hash;
            res.json({ message: 'Profile updated successfully', user: updatedUser });
        } else {
            res.status(400).json({ message: 'No changes made or update failed' });
        }
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.uploadAvatar = async (req, res) => {
    try {
        const userId = req.user.user_id;
        if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

        const avatarUrl = req.file.path; // Cloudinary URL
        await User.updateProfile(userId, { avatar_url: avatarUrl });

        res.json({ message: 'Avatar uploaded successfully', avatarUrl });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getPaymentMethods = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const methods = await User.getPaymentMethods(userId);
        res.json(methods);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.addPaymentMethod = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const data = req.body;
        const methodId = await User.addPaymentMethod(userId, data);
        res.status(201).json({ message: 'Payment method added', methodId });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.deletePaymentMethod = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const { id } = req.params;
        const success = await User.deletePaymentMethod(userId, id);
        if (success) res.json({ message: 'Payment method deleted' });
        else res.status(404).json({ message: 'Payment method not found' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Stores the uploaded CCCD photo and marks the account as pending; an admin
// reviews the photo and approves/rejects it from UserManagement.
exports.verifyIdentity = async (req, res) => {
    try {
        const userId = req.user.user_id;
        if (!req.file) return res.status(400).json({ message: 'Vui lòng tải lên ảnh CCCD/CMND.' });

        const currentUser = await User.findById(userId);
        if (!currentUser) return res.status(404).json({ message: 'User not found' });
        if (currentUser.is_verified) return res.status(400).json({ message: 'Tài khoản đã được xác thực trước đó.' });

        const cloudinaryUrl = req.file.path; // multer-cloudinary gives the uploaded Cloudinary URL, not a local path
        const success = await User.submitVerification(userId, cloudinaryUrl);
        if (!success) return res.status(400).json({ message: 'Không thể gửi yêu cầu xác thực.' });

        res.json({ message: 'Đã gửi ảnh CCCD, vui lòng chờ admin duyệt.', verification_status: 'pending' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
