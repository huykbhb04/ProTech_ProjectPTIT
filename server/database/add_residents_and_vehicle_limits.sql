-- Giới hạn phương tiện của phòng + thông tin khách thuê (thành viên, phương tiện).
-- Chạy một lần. Nếu cột/bảng đã có thì bỏ qua câu lệnh tương ứng.

-- 1. Phòng: số phương tiện tối đa và có cho để xe điện hay không (NULL = chủ trọ chưa quy định).
ALTER TABLE rooms
    ADD COLUMN max_vehicles TINYINT UNSIGNED NULL AFTER max_occupants,
    ADD COLUMN allow_electric_vehicle TINYINT(1) NULL AFTER max_vehicles;

-- 2. Thành viên ở cùng. Người đại diện (người ký hợp đồng) lấy từ hợp đồng, không lưu ở đây.
CREATE TABLE IF NOT EXISTS contract_members (
    member_id INT AUTO_INCREMENT PRIMARY KEY,
    contract_id INT NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    phone_number VARCHAR(20) NULL,
    id_number VARCHAR(20) NULL,
    relationship VARCHAR(60) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_contract_members_contract (contract_id),
    CONSTRAINT fk_contract_members_contract FOREIGN KEY (contract_id) REFERENCES contracts(contract_id) ON DELETE CASCADE
);

-- 3. Phương tiện. Xe máy, ô tô, xe máy điện cần biển số; xe đạp thì không.
CREATE TABLE IF NOT EXISTS contract_vehicles (
    vehicle_id INT AUTO_INCREMENT PRIMARY KEY,
    contract_id INT NOT NULL,
    vehicle_type ENUM('motorbike','car','electric_motorbike','bicycle') NOT NULL,
    license_plate VARCHAR(20) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_contract_vehicles_contract (contract_id),
    CONSTRAINT fk_contract_vehicles_contract FOREIGN KEY (contract_id) REFERENCES contracts(contract_id) ON DELETE CASCADE
);

-- 4. Thông báo cập nhật thông tin khách thuê: loại mới + dữ liệu chi tiết để chủ trọ mở popup.
ALTER TABLE notifications
    MODIFY COLUMN type ENUM('bill','alert','system','booking','message','resident') NOT NULL,
    ADD COLUMN data JSON NULL AFTER body;
