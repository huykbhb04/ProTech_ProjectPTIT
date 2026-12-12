const User = require('../models/userModel');
const cloudinary = require('../config/cloudinary');
const axios = require('axios');
const FormData = require('form-data');

const normalizeName = (str) => (str || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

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

exports.verifyIdentity = async (req, res) => {
    try {
        const userId = req.user.user_id;
        if (!req.file) return res.status(400).json({ message: 'Vui lòng tải lên ảnh CCCD/CMND.' });

        const currentUser = await User.findById(userId);
        if (!currentUser) return res.status(404).json({ message: 'User not found' });
        if (currentUser.is_verified) return res.status(400).json({ message: 'Tài khoản đã được xác thực trước đó.' });

        const cloudinaryUrl = req.file.path; // multer-cloudinary gives the uploaded Cloudinary URL, not a local path
        let ocrData;
        try {
            const imageResponse = await axios.get(cloudinaryUrl, { responseType: 'arraybuffer' });
            const formData = new FormData();
            formData.append('file', Buffer.from(imageResponse.data), { filename: req.file.originalname || 'cccd.jpg', contentType: req.file.mimetype || 'image/jpeg' });

            const aiResponse = await axios.post('http://localhost:8000/ocr/cccd', formData, { headers: formData.getHeaders() });
            ocrData = aiResponse.data;
        } catch (aiError) {
            console.error('AI OCR service error:', aiError.message);
            return res.status(503).json({ message: 'Dịch vụ xác thực CCCD tạm thời không khả dụng. Vui lòng thử lại sau.' });
        }

        const idNumber = ocrData?.data?.id_number;
        if (!ocrData?.success || !idNumber) {
            return res.status(400).json({ message: 'Không đọc được số CCCD/CMND từ ảnh. Vui lòng chụp ảnh rõ hơn, đủ sáng.' });
        }

        const extractedName = ocrData.data.full_name;
        if (extractedName) {
            const normalizedExtracted = normalizeName(extractedName);
            const normalizedRegistered = normalizeName(currentUser.full_name);
            const matches = normalizedRegistered && (normalizedExtracted.includes(normalizedRegistered) || normalizedRegistered.includes(normalizedExtracted));
            if (!matches) {
                return res.status(400).json({ message: `Họ tên trên CCCD ("${extractedName}") không khớp với họ tên đã đăng ký ("${currentUser.full_name}").` });
            }
        }

        const success = await User.markVerified(userId, idNumber);
        if (!success) return res.status(400).json({ message: 'Không thể cập nhật trạng thái xác thực.' });

        res.json({ message: 'Xác thực danh tính thành công', is_verified: true });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
