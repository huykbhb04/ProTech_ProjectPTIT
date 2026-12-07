const ROOM_RENTAL_TEMPLATE = {
    key: 'room-rental-vn',
    name: 'Hợp đồng thuê phòng trọ tiêu chuẩn',
    description: 'Mẫu hợp đồng thuê phòng trọ tiếng Việt có thể chỉnh sửa trước khi gửi ký.',
    sections: [
        {
            heading: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
            body: 'Độc lập – Tự do – Hạnh phúc'
        },
        {
            heading: 'HỢP ĐỒNG THUÊ PHÒNG TRỌ',
            body: 'Hôm nay, ngày {{contract_date}} tại {{building_address}}, chúng tôi ký tên dưới đây gồm có:'
        },
        {
            heading: 'BÊN CHO THUÊ PHÒNG TRỌ (Bên A)',
            body: 'Ông/bà: {{landlord_name}}\nSố điện thoại: {{landlord_phone}}\nĐịa chỉ: {{landlord_address}}'
        },
        {
            heading: 'BÊN THUÊ PHÒNG TRỌ (Bên B)',
            body: 'Ông/bà: {{tenant_name}}\nSố CCCD/CMND: {{tenant_id_number}}\nNgày sinh: {{tenant_dob}}\nĐịa chỉ thường trú: {{tenant_address}}'
        },
        {
            heading: '1. Nội dung thuê phòng trọ',
            body: 'Bên A cho Bên B thuê phòng {{room_number}} tại {{building_name}}, địa chỉ {{building_address}}. Thời hạn thuê từ {{start_date}} đến {{end_date}}. Giá thuê: {{monthly_price}} đồng/tháng. Tiền đặt cọc: {{deposit_amount}} đồng. Chưa bao gồm chi phí điện, nước và dịch vụ theo thỏa thuận.'
        },
        {
            heading: '2. Trách nhiệm Bên A',
            body: 'Đảm bảo căn nhà cho thuê không có tranh chấp, khiếu kiện. Đăng ký với chính quyền địa phương về thủ tục cho thuê phòng trọ và bàn giao phòng đúng thỏa thuận.'
        },
        {
            heading: '3. Trách nhiệm Bên B',
            body: 'Thanh toán tiền thuê phòng hàng tháng vào ngày {{payment_day}}, cùng tiền điện, nước và dịch vụ. Giữ gìn tài sản, sửa chữa hư hỏng do lỗi sử dụng. Chỉ sử dụng phòng vào mục đích ở, không chứa chất cháy nổ, hàng cấm hoặc thực hiện hành vi vi phạm pháp luật. Không tự ý cải tạo kiến trúc phòng khi chưa được Bên A đồng ý.'
        },
        {
            heading: '4. Điều khoản thực hiện',
            body: 'Hai bên nghiêm túc thực hiện các quy định trong thời hạn thuê. Nếu một bên chấm dứt trước hạn phải báo cho bên còn lại ít nhất 01 tháng, trừ trường hợp hai bên có thỏa thuận khác. Mọi sửa đổi, bổ sung phải được lập thành văn bản hoặc phụ lục hợp đồng.'
        },
        {
            heading: '5. Xác nhận và chữ ký',
            body: 'Hai bên xác nhận đã đọc, hiểu và tự nguyện ký hợp đồng này. Hợp đồng có hiệu lực sau khi hai bên hoàn tất ký điện tử theo quy trình của hệ thống.'
        }
    ]
};

const CONTRACT_TEMPLATES = [ROOM_RENTAL_TEMPLATE];

const cloneTemplate = (template) => JSON.parse(JSON.stringify(template));

module.exports = { CONTRACT_TEMPLATES, cloneTemplate };
