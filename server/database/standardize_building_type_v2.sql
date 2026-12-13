-- Chuẩn hóa buildings.type thành 4 mã chính thức: room, mini_apartment, apartment, house
-- Trước đây UI chỉ có 3 option và dùng 'apartment' để lưu cho "Chung cư mini",
-- khiến dự đoán giá AI và các điều kiện hiển thị bị sai (xem AiPriceSuggestionWidget.jsx / propertyController.js).
-- Giờ 'apartment' chỉ còn nghĩa là "Căn hộ chung cư" thật, "Chung cư mini" dùng mã mới 'mini_apartment'.

-- 1. Các building đang là 'apartment' (ý nghĩa cũ: Chung cư mini) -> chuyển sang mã mới 'mini_apartment'
UPDATE buildings SET type = 'mini_apartment' WHERE type = 'apartment';

-- 2. Giá trị rác/legacy 'hostel' (không còn option nào trên UI tạo ra giá trị này) -> gần nhất là Phòng trọ
UPDATE buildings SET type = 'room' WHERE type = 'hostel';

-- 3. Phòng ngừa các giá trị lạ khác không thuộc 4 mã chính thức -> fallback về 'room'
UPDATE buildings SET type = 'room' WHERE type NOT IN ('room', 'mini_apartment', 'apartment', 'house');

-- 4. Cập nhật default của cột cho khớp với mã mới (mặc định chung là Phòng trọ)
ALTER TABLE buildings MODIFY COLUMN type VARCHAR(50) DEFAULT 'room';
