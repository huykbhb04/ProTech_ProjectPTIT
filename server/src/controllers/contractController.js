const Contract = require('../models/contractModel');
const Booking = require('../models/bookingModel');
const Property = require('../models/propertyModel');
const Notification = require('../models/notificationModel');
const { getUserId, getContractForLandlord, getContractForTenant } = require('../middleware/ownershipMiddleware');

const getTemplateConfig = () => require('../config/contractTemplates');
const { draftDates } = require('../utils/contractDates');
const { roomPrices, withContractPrices } = require('../utils/contractPrices');
const getTemplates = () => getTemplateConfig().CONTRACT_TEMPLATES;
const cloneTemplate = template => getTemplateConfig().cloneTemplate(template);

const parseDate = value => {
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime()) ? null : date;
};

const validateDraftPayload = ({ start_date, end_date, monthly_price, deposit_amount, contract_content, payment_day, management_fee, internet_fee, allowMissingDates = false }) => {
    if (!allowMissingDates && (!parseDate(start_date) || !parseDate(end_date) || parseDate(end_date) <= parseDate(start_date))) {
        return 'Ngày bắt đầu và ngày kết thúc không hợp lệ.';
    }
    if (!allowMissingDates && (!start_date || !end_date)) return 'Vui lòng nhập ngày bắt đầu và ngày kết thúc.';
    if (start_date && end_date && (!parseDate(start_date) || !parseDate(end_date) || parseDate(end_date) <= parseDate(start_date))) return 'Ngày bắt đầu và ngày kết thúc không hợp lệ.';
    if (!Number.isFinite(Number(monthly_price)) || Number(monthly_price) <= 0) return 'Giá thuê phải lớn hơn 0.';
    if (!Number.isFinite(Number(deposit_amount)) || Number(deposit_amount) < 0) return 'Tiền cọc không hợp lệ.';
    if (!contract_content || !Array.isArray(contract_content.sections) || !contract_content.sections.length) {
        return 'Nội dung hợp đồng phải có ít nhất một điều khoản.';
    }
    if (contract_content.sections.some(section => !String(section.heading || '').trim() || !String(section.body || '').trim())) {
        return 'Tiêu đề và nội dung điều khoản không được để trống.';
    }
    return validateBillingTerms({ payment_day, management_fee, internet_fee });
};

const validateBillingTerms = ({ payment_day, management_fee, internet_fee }) => {
    if (payment_day !== undefined && (!Number.isInteger(Number(payment_day)) || Number(payment_day) < 1 || Number(payment_day) > 28)) {
        return 'Ngày thanh toán định kỳ phải từ 1 đến 28.';
    }
    if (management_fee !== undefined && (!Number.isFinite(Number(management_fee)) || Number(management_fee) < 0)) return 'Phí quản lý không hợp lệ.';
    if (internet_fee !== undefined && (!Number.isFinite(Number(internet_fee)) || Number(internet_fee) < 0)) return 'Phí internet không hợp lệ.';
    return null;
};

const normalizeSignature = value => {
    if (typeof value !== 'string' || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value)) return null;
    if (value.length > 2 * 1024 * 1024) return null;
    return value;
};

exports.getTenantDraftForBooking = async (req, res) => {
    try {
        const draft = await Contract.getDraftForTenantBooking(getUserId(req.user), req.query.bookingId);
        if (!draft) return res.status(404).json({ message: 'Chủ trọ chưa gửi hợp đồng cho lịch hẹn này.' });
        res.json(draft);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.claimDraftContract = async (req, res) => {
    try {
        const { id } = req.params;
        const { bookingId, start_date, end_date } = req.body;
        if (!parseDate(start_date) || !parseDate(end_date) || parseDate(end_date) <= parseDate(start_date)) {
            return res.status(400).json({ message: 'Vui lòng nhập ngày bắt đầu và ngày kết thúc hợp lệ.' });
        }
        // The service fee is charged per person, so the headcount signed here is what gets billed.
        const occupants = req.body.occupants === undefined ? 1 : Number(req.body.occupants);
        if (!Number.isInteger(occupants) || occupants < 1 || occupants > 20) {
            return res.status(400).json({ message: 'Số người ở không hợp lệ.' });
        }
        const booking = await Booking.findById(bookingId);
        const tenantId = getUserId(req.user);
        if (!booking || booking.tenant_id !== tenantId || booking.status !== 'completed') {
            return res.status(403).json({ message: 'Lịch hẹn không thuộc quyền của bạn hoặc chưa hoàn tất.' });
        }
        const room = await Property.getRoomById(booking.room_id);
        if (room?.max_occupants && occupants > Number(room.max_occupants)) {
            return res.status(400).json({ message: `Phòng này cho tối đa ${room.max_occupants} người ở.` });
        }
        const claimed = await Contract.claimDraftForTenant(id, tenantId, bookingId, booking.landlord_id, start_date, end_date, occupants);
        if (!claimed) return res.status(409).json({ message: 'Hợp đồng đã được người khác nhận hoặc không còn là bản nháp.' });
        res.json({ success: true, message: 'Đã nhận hợp đồng, bạn có thể tiếp tục điền thông tin và ký.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
exports.getContractTemplates = async (req, res) => {
    res.json(getTemplates().map(({ key, name, description, sections }) => ({ key, name, description, sections })));
};

exports.getLandlordCreationOptions = async (req, res) => {
    try {
        const options = await Contract.getLandlordCreationOptions(getUserId(req.user));
        res.json(options);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.createLandlordContract = async (req, res) => {
    try {
        const landlordId = getUserId(req.user);
        const { buildingId, roomId, templateKey = null, contract_content, monthly_price, deposit_amount } = req.body;
        const building = await Property.getBuildingById(buildingId);
        if (!building || building.landlord_id !== landlordId) return res.status(404).json({ message: 'Không tìm thấy tòa nhà thuộc quyền quản lý.' });
        const room = await Property.getRoomById(roomId);
        if (!room || Number(room.building_id) !== Number(buildingId)) return res.status(400).json({ message: 'Phòng không thuộc tòa nhà đã chọn.' });
        const template = templateKey ? getTemplates().find(item => item.key === templateKey) : null;
        if (templateKey && !template) return res.status(400).json({ message: 'Mẫu hợp đồng không hợp lệ.' });
        const content = contract_content || (template ? cloneTemplate(template) : null);
        const billing = {};
        for (const key of ['payment_day', 'management_fee', 'internet_fee']) {
            if (req.body[key] !== undefined && req.body[key] !== '') billing[key] = req.body[key];
        }
        const validationError = validateDraftPayload({ monthly_price, deposit_amount, contract_content: content, ...billing, allowMissingDates: true });
        if (validationError) return res.status(400).json({ message: validationError });
        const contractId = await Contract.createDraft({ bookingId: null, tenantId: null, roomId, buildingId, start_date: null, end_date: null, monthly_price, deposit_amount, contract_content: content, template_key: templateKey, ...billing, service_commitments: roomPrices(room) });
        res.status(201).json({ success: true, contractId, message: 'Đã tạo bản dự thảo hợp đồng.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateDraftContract = async (req, res) => {
    try {
        const { id } = req.params;
        const contract = await getContractForLandlord(id, getUserId(req.user));
        if (!contract) return res.status(404).json({ message: 'Không tìm thấy hợp đồng thuộc quyền quản lý.' });
        if (contract.status !== 'draft') return res.status(409).json({ message: 'Chỉ có thể chỉnh sửa hợp đồng nháp.' });
        const payload = { ...req.body };
        const validationError = validateDraftPayload({ ...payload, allowMissingDates: true });
        if (validationError) return res.status(400).json({ message: validationError });
        if (payload.template_key && !getTemplates().some(item => item.key === payload.template_key)) return res.status(400).json({ message: 'Mẫu hợp đồng không hợp lệ.' });
        if (!await Contract.updateDraft(id, payload)) return res.status(409).json({ message: 'Hợp đồng đã thay đổi, vui lòng tải lại.' });
        res.json({ success: true, message: 'Đã cập nhật bản dự thảo hợp đồng.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const saveSignature = (role, getContract) => async (req, res) => {
    try {
        const contract = await getContract(req.params.id, getUserId(req.user));
        if (!contract) return res.status(404).json({ message: 'Không tìm thấy hợp đồng.' });
        const signature = normalizeSignature(req.body.signature);
        if (!signature) return res.status(400).json({ message: 'Chữ ký không hợp lệ hoặc vượt quá kích thước cho phép.' });
        if (!await Contract.saveSignature(req.params.id, role, signature)) return res.status(409).json({ message: 'Hợp đồng không còn ở trạng thái có thể lưu chữ ký.' });
        res.json({ success: true, message: 'Đã lưu chữ ký.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.saveTenantSignature = saveSignature('tenant', getContractForTenant);
exports.saveLandlordSignature = saveSignature('landlord', getContractForLandlord);

exports.createContractFromBooking = async (req, res) => {
    try {
        const { bookingId } = req.body;
        const booking = await Booking.findById(bookingId);

        if (!booking) {
            return res.status(404).json({ message: 'Không tìm thấy thông tin đặt lịch.' });
        }

        // Both sides must own the booking relationship.
        const actorId = getUserId(req.user);
        const isLandlord = req.user.role === 'landlord';
        if (isLandlord && booking.landlord_id !== actorId) {
            return res.status(403).json({ message: 'Không có quyền tạo hợp đồng cho lịch hẹn này.' });
        }
        if (!isLandlord && booking.tenant_id !== actorId) {
            return res.status(403).json({ message: 'Không có quyền tạo hợp đồng cho lịch hẹn này.' });
        }
        if (booking.status !== 'completed') {
            return res.status(400).json({ message: 'Chỉ có thể tạo hợp đồng sau khi lịch xem phòng đã hoàn thành.' });
        }

        // Check if contract already exists
        const existing = await Contract.getByBookingId(bookingId);
        if (existing) {
            return res.json({ success: true, contractId: existing.contract_id, message: 'Hợp đồng đã tồn tại.' });
        }

        // Get room details for price/info
        const room = await Property.getRoomById(booking.room_id);

        // Prepare default contract data
        // Subtract viewing deposit (already paid) from security deposit
        const paidViewingDeposit = parseFloat(booking.deposit_amount) || 0;
        const totalSecurityDeposit = room.deposit_amount || room.base_price;
        const remainingDeposit = Math.max(0, totalSecurityDeposit - paidViewingDeposit);

        const contractData = {
            ...draftDates(),
            deposit_amount: remainingDeposit,
            monthly_price: room.rent_price || room.base_price,
            template_key: 'room-rental-vn',
            service_commitments: roomPrices(room),
            contract_content: cloneTemplate(getTemplates()[0])
        };

        const validationError = validateDraftPayload(contractData);
        if (validationError) return res.status(400).json({ message: validationError });
        const contractId = await Contract.createFromBooking(booking, contractData);

        res.status(201).json({
            success: true,
            contractId,
            message: 'Đã tạo bản dự thảo hợp đồng.'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.uploadTenantCCCD = async (req, res) => {
    try {
        const { id } = req.params;
        const contract = await getContractForTenant(id, getUserId(req.user));
        if (!contract) {
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }

        if (!req.files || !req.files.front || !req.files.back) {
            return res.status(400).json({ message: 'Vui lòng upload cả 2 mặt CCCD (front và back).' });
        }

        const frontUrl = req.files.front[0].path; // Cloudinary URL
        const backUrl = req.files.back[0].path;

        await Contract.saveTenantCCCD(id, frontUrl, backUrl);

        res.json({
            success: true,
            message: 'Đã lưu ảnh CCCD thành công.',
            frontUrl,
            backUrl
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateTenantInfo = async (req, res) => {
    try {
        const { id } = req.params;
        const contract = await getContractForTenant(id, getUserId(req.user));
        if (!contract) {
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }

        const { full_name, id_number, dob, address } = req.body;

        if (!full_name || !id_number || !dob || !address) {
            return res.status(400).json({ message: 'Vui lòng điền đầy đủ thông tin cá nhân.' });
        }

        await Contract.updateTenantPersonalInfo(id, { full_name, id_number, dob, address });

        res.json({
            success: true,
            message: 'Đã cập nhật thông tin cá nhân thành công.'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getLandlordContracts = async (req, res) => {
    try {
        const contracts = await Contract.getContractsByLandlord(getUserId(req.user));
        res.json(contracts);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateContractTerms = async (req, res) => {
    try {
        const { id } = req.params;
        const { terms } = req.body;
        const contract = await getContractForLandlord(id, getUserId(req.user));
        if (!contract) {
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }

        if (!terms || !Array.isArray(terms)) {
            return res.status(400).json({ message: 'Điều khoản phải là một mảng.' });
        }

        await Contract.updateContractTerms(id, terms);
        res.json({ success: true, message: 'Đã cập nhật điều khoản hợp đồng.' });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

exports.uploadLandlordCCCD = async (req, res) => {
    try {
        const { id } = req.params;
        const contract = await getContractForLandlord(id, getUserId(req.user));
        if (!contract) {
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }

        if (!req.files || !req.files.front || !req.files.back) {
            return res.status(400).json({ message: 'Vui lòng upload cả 2 mặt CCCD (front và back).' });
        }

        const frontUrl = req.files.front[0].path;
        const backUrl = req.files.back[0].path;

        await Contract.saveLandlordCCCD(id, frontUrl, backUrl);

        res.json({
            success: true,
            message: 'Đã lưu ảnh CCCD thành công.',
            frontUrl,
            backUrl
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getContractDetail = async (req, res) => {
    try {
        const { id } = req.params;
        const contract = await Contract.getById(id);
        if (!contract) {
            return res.status(404).json({ message: 'Không tìm thấy hợp đồng.' });
        }

        const actorId = getUserId(req.user);
        if (contract.tenant_id !== actorId && contract.landlord_id !== actorId) {
            if (!(req.user.role === 'tenant' && req.query.bookingId && contract.tenant_id === null)) {
                return res.status(403).json({ message: 'Bạn không có quyền xem hợp đồng này.' });
            }
            const draft = await Contract.getDraftForTenantBooking(actorId, req.query.bookingId);
            if (!draft || Number(draft.contract_id) !== Number(id)) return res.status(403).json({ message: 'Bạn không có quyền xem hợp đồng này.' });
        }

        res.json(contract);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.tenantSignContract = async (req, res) => {
    try {
        const { id } = req.params;
        const contract = await getContractForTenant(id, getUserId(req.user));
        if (!contract) {
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }

        if (contract.status !== 'draft') {
            return res.status(400).json({ message: 'Hợp đồng không ở trạng thái có thể ký.' });
        }
        if (!contract.tenant_signature_data) {
            return res.status(400).json({ message: 'Vui lòng lưu chữ ký điện tử trước khi ký hợp đồng.' });
        }

        // Validate CCCD and personal info are complete
        const validation = await Contract.validateContractReadyToSign(id);
        if (!validation.ready) {
            return res.status(400).json({
                message: 'Vui lòng hoàn tất thông tin trước khi ký hợp đồng.',
                missing: validation.missing
            });
        }

        await Contract.tenantSign(id);

        // Notify landlord
        await Notification.create(
            contract.landlord_id,
            'Hợp đồng đã được người thuê ký',
            `Người thuê ${req.user.full_name} đã ký hợp đồng cho phòng ${contract.room_number}. Vui lòng kiểm tra và ký xác nhận.`,
            'system'
        );

        res.json({ success: true, message: 'Bạn đã ký hợp đồng thành công. Chờ chủ nhà ký xác nhận.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.landlordSignContract = async (req, res) => {
    try {
        const { id } = req.params;
        const contract = await getContractForLandlord(id, getUserId(req.user));
        if (!contract) {
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }

        if (contract.status !== 'signed_by_tenant') {
            return res.status(400).json({ message: 'Người thuê chưa ký hợp đồng này.' });
        }
        if (!contract.landlord_signature_data) {
            return res.status(400).json({ message: 'Vui lòng lưu chữ ký điện tử trước khi ký hợp đồng.' });
        }

        await Contract.landlordSign(id);

        await Notification.create(
            contract.tenant_id,
            'Hợp đồng thuê phòng đã chính thức kích hoạt',
            `Chủ nhà đã ký xác nhận hợp đồng phòng ${contract.room_number}. Hợp đồng hiện đã có hiệu lực.`,
            'system'
        );

        res.json({ success: true, message: 'Hợp đồng đã được ký kết thành công. Phòng đã chuyển sang trạng thái đã thuê.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.landlordRejectContract = async (req, res) => {
    try {
        const { id } = req.params;
        const contract = await getContractForLandlord(id, getUserId(req.user));
        if (!contract) {
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }

        if (contract.status !== 'signed_by_tenant') {
            return res.status(400).json({ message: 'Chỉ có thể từ chối hợp đồng đang chờ xác nhận.' });
        }

        await Contract.landlordReject(id);

        await Notification.create(
            contract.tenant_id,
            'Hợp đồng đã bị từ chối',
            `Chủ nhà đã từ chối hợp đồng phòng ${contract.room_number}.`,
            'system'
        );

        res.json({ success: true, message: 'Đã từ chối hợp đồng.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.landlordCancelContract = async (req, res) => {
    try {
        const { id } = req.params;
        const contract = await getContractForLandlord(id, getUserId(req.user));
        if (!contract) {
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }

        if (contract.status !== 'active') {
            return res.status(400).json({ message: 'Chỉ có thể hủy hợp đồng đang hoạt động.' });
        }

        await Contract.landlordCancel(id);

        await Notification.create(
            contract.tenant_id,
            'Hợp đồng đã bị chấm dứt',
            `Chủ nhà đã chấm dứt hợp đồng phòng ${contract.room_number}.`,
            'system'
        );

        res.json({ success: true, message: 'Đã hủy hợp đồng.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.saveContractHandover = async (req, res) => {
    try {
        const { id } = req.params;
        const handoverData = req.body;

        // Verify ownership
        const contract = await getContractForLandlord(id, getUserId(req.user));
        if (!contract) {
            return res.status(403).json({ message: 'Không có quyền thực hiện.' });
        }

        // Validate required fields
        if (handoverData.electricity_index === undefined || handoverData.electricity_index === null ||
            handoverData.water_index === undefined || handoverData.water_index === null) {
            return res.status(400).json({
                message: 'Vui lòng nhập chỉ số điện và nước.'
            });
        }

        await Contract.saveHandoverInfo(id, handoverData);

        res.json({
            success: true,
            message: 'Đã lưu thông tin bàn giao thành công.'
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getRoomAssets = async (req, res) => {
    try {
        const { id } = req.params; // contract_id
        const contract = await Contract.getById(id);

        if (!contract) {
            return res.status(404).json({ message: 'Không tìm thấy hợp đồng.' });
        }

        // Verify access (landlord or tenant)
        const actorId = getUserId(req.user);
        if (contract.landlord_id !== actorId && contract.tenant_id !== actorId) {
            return res.status(403).json({ message: 'Không có quyền truy cập.' });
        }

        const assets = await Contract.getRoomAssets(contract.room_id);
        res.json(assets);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getUtilityConfigs = async (req, res) => {
    try {
        const { id } = req.params; // contract_id
        const contract = await Contract.getById(id);

        if (!contract) {
            return res.status(404).json({ message: 'Không tìm thấy hợp đồng.' });
        }

        // Verify access (landlord or tenant)
        const actorId = getUserId(req.user);
        if (contract.landlord_id !== actorId && contract.tenant_id !== actorId) {
            return res.status(403).json({ message: 'Không có quyền truy cập.' });
        }

        const configs = await Contract.getUtilityConfigs(contract.landlord_id);
        res.json(withContractPrices(configs, contract.service_commitments));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getCurrentTenantContract = async (req, res) => {
    try {
        const contractId = await Contract.getCurrentContractId(getUserId(req.user));
        if (!contractId) return res.json(null);
        res.json(await Contract.getById(contractId));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getTenantContracts = async (req, res) => {
    try {
        const contracts = await Contract.getTenantContracts(getUserId(req.user));
        res.json(contracts);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

const formatDate = value => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString('vi-VN');
};
const formatMoney = value => new Intl.NumberFormat('vi-VN').format(Number(value) || 0);

// Fills the {{placeholders}} in the stored template with the contract's real data.
const renderContractText = (text, contract) => {
    const values = {
        contract_date: formatDate(contract.tenant_signed_at || contract.start_date || new Date()),
        building_name: contract.building_name,
        building_address: contract.building_address,
        room_number: contract.room_number,
        landlord_name: contract.landlord_name,
        landlord_phone: contract.landlord_phone,
        landlord_address: contract.building_address,
        tenant_name: contract.tenant_full_name || contract.tenant_name,
        tenant_id_number: contract.tenant_id_number,
        tenant_dob: formatDate(contract.tenant_dob),
        tenant_address: contract.tenant_address,
        start_date: formatDate(contract.start_date),
        end_date: formatDate(contract.end_date),
        monthly_price: formatMoney(contract.monthly_price),
        deposit_amount: formatMoney(contract.deposit_amount),
        payment_day: contract.payment_day,
    };
    return String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
        const value = values[key];
        return value === undefined || value === null || value === '' ? '……' : value;
    });
};

exports.getContractDocument = async (req, res) => {
    try {
        const contract = await Contract.getById(req.params.id);
        if (!contract) return res.status(404).json({ message: 'Không tìm thấy hợp đồng.' });

        const actorId = getUserId(req.user);
        if (contract.tenant_id !== actorId && contract.landlord_id !== actorId) {
            return res.status(403).json({ message: 'Bạn không có quyền xem hợp đồng này.' });
        }

        let content = contract.contract_content;
        if (typeof content === 'string') {
            try { content = JSON.parse(content); } catch { content = null; }
        }
        let sections = Array.isArray(content?.sections) ? content.sections : [];
        // Legacy contracts stored a flat { key: text } "terms" object instead of sections.
        if (!sections.length && content?.terms && typeof content.terms === 'object') {
            sections = Object.entries(content.terms).map(([heading, body]) => ({ heading: heading.replace(/_/g, ' '), body: String(body) }));
        }

        res.json({
            contract_id: contract.contract_id,
            contract_code: contract.contract_code,
            status: contract.status,
            sections: sections.map(section => ({
                heading: renderContractText(section.heading, contract),
                body: renderContractText(section.body, contract),
            })),
            landlord: { name: contract.landlord_name, signature: contract.landlord_signature_data, signed_at: contract.landlord_signed_at },
            tenant: { name: contract.tenant_full_name || contract.tenant_name, signature: contract.tenant_signature_data, signed_at: contract.tenant_signed_at },
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = exports;
