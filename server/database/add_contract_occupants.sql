-- Số người ở khai báo trong hợp đồng.
-- Phí dịch vụ tính theo người mỗi tháng, nên hóa đơn lấy phí dịch vụ x số người này.
-- Hợp đồng cũ mặc định 1 người để hóa đơn đã có không bị đổi cách tính.
ALTER TABLE contracts
    ADD COLUMN occupants TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER end_date;
