const PaymentMethod = require('../models/platformPaymentMethodModel');
const gateway = require('../services/paymentGateway');

const isProviderConfigured = (provider) => {
    if (provider === 'vnpay') return gateway.isVnpayConfigured();
    if (provider === 'momo') return gateway.isMomoConfigured();
    return gateway.isSepayConfigured();
};

const withConfigured = (row) => ({ ...row, is_active: Boolean(row.is_active), configured: isProviderConfigured(row.provider) });

const parseBody = (body = {}) => {
    const provider = String(body.provider || '').toLowerCase();
    const name = String(body.name || '').trim().replace(/\s+/g, ' ');
    const description = String(body.description || '').trim();
    const sortOrder = Number.parseInt(body.sort_order, 10);
    if (!PaymentMethod.PROVIDERS.includes(provider)) return { error: 'Vui lòng chọn cổng thanh toán hợp lệ.' };
    if (!name || name.length > 100) return { error: 'Tên phương thức không được để trống (tối đa 100 ký tự).' };
    if (description.length > 255) return { error: 'Mô tả tối đa 255 ký tự.' };
    return {
        value: {
            provider, name, description,
            is_active: body.is_active === undefined ? true : Boolean(body.is_active),
            sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
        },
    };
};

// ----- Admin -----
exports.adminList = async (req, res) => {
    try {
        res.json((await PaymentMethod.getAll()).map(withConfigured));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không tải được danh sách phương thức thanh toán.' });
    }
};

exports.adminCreate = async (req, res) => {
    try {
        const { value, error } = parseBody(req.body);
        if (error) return res.status(400).json({ message: error });
        const id = await PaymentMethod.create(value);
        res.status(201).json(withConfigured(await PaymentMethod.getById(id)));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không thêm được phương thức thanh toán.' });
    }
};

exports.adminUpdate = async (req, res) => {
    try {
        const { value, error } = parseBody(req.body);
        if (error) return res.status(400).json({ message: error });
        if (!(await PaymentMethod.update(req.params.id, value))) return res.status(404).json({ message: 'Không tìm thấy phương thức thanh toán.' });
        res.json(withConfigured(await PaymentMethod.getById(req.params.id)));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không cập nhật được phương thức thanh toán.' });
    }
};

exports.adminToggle = async (req, res) => {
    try {
        const current = await PaymentMethod.getById(req.params.id);
        if (!current) return res.status(404).json({ message: 'Không tìm thấy phương thức thanh toán.' });
        await PaymentMethod.setActive(req.params.id, !current.is_active);
        res.json(withConfigured(await PaymentMethod.getById(req.params.id)));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không đổi được trạng thái.' });
    }
};

exports.adminDelete = async (req, res) => {
    try {
        if (!(await PaymentMethod.remove(req.params.id))) return res.status(404).json({ message: 'Không tìm thấy phương thức thanh toán.' });
        res.json({ message: 'Đã xóa phương thức thanh toán.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không xóa được phương thức thanh toán.' });
    }
};

// ----- Landlord: only what can actually be paid right now -----
exports.landlordList = async (req, res) => {
    try {
        const rows = (await PaymentMethod.getActive()).filter((row) => isProviderConfigured(row.provider));
        res.json(rows.map(({ method_id, provider, name, description }) => ({ method_id, provider, name, description })));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Không tải được phương thức thanh toán.' });
    }
};

exports.isProviderConfigured = isProviderConfigured;
