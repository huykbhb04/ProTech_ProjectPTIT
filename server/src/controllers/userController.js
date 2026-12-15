const bcrypt = require('bcrypt');
const User = require('../models/userModel');
const gateway = require('../services/paymentGateway');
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

// Tài khoản nhận thanh toán của chủ trọ (một tài khoản cho mỗi chủ trọ, lưu ở users.bank_*).
// Chưa nhập thì dùng tài khoản SePay mà hệ thống đang dùng để thu tiền, nên luôn có một tài khoản mặc định.
const requireLandlord = (req, res) => {
    if (req.user.role !== 'landlord') {
        res.status(403).json({ message: 'Chỉ chủ trọ mới có tài khoản nhận thanh toán.' });
        return false;
    }
    return true;
};

const receivingAccountOf = (user) => {
    const system = gateway.bankInfo();
    const custom = user.bank_name && user.bank_account_number && user.bank_account_name;
    return {
        method: 'bank_transfer',
        is_default: !custom,
        bank_name: custom ? user.bank_name : system.bankName,
        account_number: custom ? user.bank_account_number : system.accountNumber,
        account_name: custom ? user.bank_account_name : system.accountName,
        system_default: { bank_name: system.bankName, account_number: system.accountNumber, account_name: system.accountName },
    };
};

exports.getReceivingAccount = async (req, res) => {
    try {
        if (!requireLandlord(req, res)) return;
        res.json(receivingAccountOf(await User.findById(req.user.user_id)));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không tải được tài khoản nhận thanh toán.' });
    }
};

exports.saveReceivingAccount = async (req, res) => {
    try {
        if (!requireLandlord(req, res)) return;
        const bankName = String(req.body?.bank_name ?? '').trim().replace(/\s+/g, ' ');
        const accountNumber = String(req.body?.account_number ?? '').replace(/\s/g, '');
        // Tên chủ tài khoản ngân hàng viết hoa không dấu: tự bỏ dấu cho người nhập.
        const accountName = String(req.body?.account_name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').trim().replace(/\s+/g, ' ').toUpperCase();
        if (!bankName || bankName.length > 50) return res.status(400).json({ message: 'Vui lòng chọn ngân hàng.' });
        if (!/^\d{6,19}$/.test(accountNumber)) return res.status(400).json({ message: 'Số tài khoản phải gồm 6-19 chữ số.' });
        if (!/^[A-Z ]{2,60}$/.test(accountName)) return res.status(400).json({ message: 'Tên chủ tài khoản viết hoa, không dấu (ví dụ: NGUYEN VAN A).' });

        await User.setBankAccount(req.user.user_id, bankName, accountNumber, accountName);
        res.json({ message: 'Đã lưu tài khoản nhận thanh toán.', account: receivingAccountOf(await User.findById(req.user.user_id)) });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không lưu được tài khoản nhận thanh toán.' });
    }
};

// Xóa tài khoản đã nhập để quay về tài khoản mặc định của hệ thống.
exports.resetReceivingAccount = async (req, res) => {
    try {
        if (!requireLandlord(req, res)) return;
        await User.setBankAccount(req.user.user_id, null, null, null);
        res.json({ message: 'Đã dùng lại tài khoản mặc định.', account: receivingAccountOf(await User.findById(req.user.user_id)) });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không đặt lại được tài khoản nhận thanh toán.' });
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

// Đổi mật khẩu khi đang đăng nhập: phải nhập đúng mật khẩu hiện tại.
// Nhập sai quá nhiều lần thì tạm khóa để người cầm phiên đăng nhập không dò được mật khẩu.
const MIN_NEW_PASSWORD_LENGTH = 8;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const passwordAttempts = new Map(); // userId -> { count, lockedUntil }

exports.changePassword = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const { currentPassword, newPassword } = req.body || {};
        if (typeof currentPassword !== 'string' || !currentPassword || typeof newPassword !== 'string' || !newPassword) {
            return res.status(400).json({ message: 'Vui lòng nhập mật khẩu hiện tại và mật khẩu mới.' });
        }
        if (newPassword.length < MIN_NEW_PASSWORD_LENGTH) {
            return res.status(400).json({ message: `Mật khẩu mới phải có ít nhất ${MIN_NEW_PASSWORD_LENGTH} ký tự.` });
        }
        if (newPassword === currentPassword) {
            return res.status(400).json({ message: 'Mật khẩu mới phải khác mật khẩu hiện tại.' });
        }

        const attempt = passwordAttempts.get(userId);
        if (attempt?.lockedUntil > Date.now()) {
            const minutes = Math.ceil((attempt.lockedUntil - Date.now()) / 60000);
            return res.status(429).json({ message: `Bạn nhập sai quá nhiều lần. Vui lòng thử lại sau ${minutes} phút.` });
        }

        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });

        // 400 chứ không phải 401: 401 làm giao diện tự đăng xuất.
        if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
            // Khi khóa, bộ đếm được đặt lại về 0 nên hết hạn khóa là đếm lại từ đầu.
            const count = (attempt?.count || 0) + 1;
            passwordAttempts.set(userId, count >= MAX_FAILED_ATTEMPTS ? { count: 0, lockedUntil: Date.now() + LOCK_MS } : { count, lockedUntil: 0 });
            return res.status(400).json({ message: 'Mật khẩu hiện tại không đúng.' });
        }

        passwordAttempts.delete(userId);
        await User.updatePassword(userId, await bcrypt.hash(newPassword, 10));
        res.json({ message: 'Đã đổi mật khẩu.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không đổi được mật khẩu.' });
    }
};
