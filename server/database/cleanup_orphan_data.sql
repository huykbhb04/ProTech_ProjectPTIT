-- Dọn dữ liệu mồ côi (orphan) trên DB `phongtro`, phát sinh do thiếu FK sau khi
-- `rooms` / `room_listings` bị reset/seed lại (ID nhảy dải: rooms cũ 1-32 -> hiện tại 127-213,
-- room_listings cũ 1-11 -> hiện tại 50-126) mà các bảng con không được dọn theo.
-- CHỈ LÀ SCRIPT — CHƯA CHẠY. Review kỹ số liệu COUNT ở mỗi bước trước khi bỏ comment phần DELETE.
--
-- Thứ tự xóa tôn trọng quan hệ cha-con đã kiểm tra thủ công:
--   contracts (orphan theo room_id) không có bills/check_in_out_logs con -> xóa an toàn
--   bookings (orphan theo room_id) không còn contract nào trỏ tới (đã xóa ở bước trên) -> xóa an toàn
--   reviews, maintenance_requests, room_assets, service_readings: lá, không có bảng con -> xóa an toàn
--   utility_configs: lá, không có bảng con -> xóa an toàn
--   saved_listings: lá, không có bảng con -> xóa an toàn
--   notifications: lá, không có bảng con -> xóa an toàn
--   listing_payments: KHÔNG xóa (là lịch sử tiền thật) -> chỉ gỡ listing_id lỏng (set NULL) để hết orphan

START TRANSACTION;

-- 1. Xem lại số liệu sẽ bị ảnh hưởng (chạy riêng các SELECT này trước nếu muốn soát lại)
-- SELECT COUNT(*) FROM contracts WHERE room_id NOT IN (SELECT room_id FROM rooms);              -- 3
-- SELECT COUNT(*) FROM bookings WHERE room_id NOT IN (SELECT room_id FROM rooms);                -- 8
-- SELECT COUNT(*) FROM reviews WHERE room_id NOT IN (SELECT room_id FROM rooms);                 -- 8
-- SELECT COUNT(*) FROM maintenance_requests WHERE room_id NOT IN (SELECT room_id FROM rooms);    -- 1
-- SELECT COUNT(*) FROM room_assets WHERE room_id NOT IN (SELECT room_id FROM rooms);              -- 44
-- SELECT COUNT(*) FROM service_readings WHERE room_id NOT IN (SELECT room_id FROM rooms);         -- 34
-- SELECT COUNT(*) FROM utility_configs WHERE landlord_id NOT IN (SELECT user_id FROM users);      -- 20
-- SELECT COUNT(*) FROM saved_listings WHERE listing_id NOT IN (SELECT listing_id FROM room_listings); -- 4
-- SELECT COUNT(*) FROM notifications WHERE user_id NOT IN (SELECT user_id FROM users);            -- 2
-- SELECT COUNT(*) FROM listing_payments WHERE listing_id IS NOT NULL AND listing_id NOT IN (SELECT listing_id FROM room_listings); -- 31

-- 2. Hợp đồng mồ côi (room_id không còn tồn tại) — kiểm tra lại: không có bills/check_in_out_logs con
DELETE FROM contracts WHERE room_id NOT IN (SELECT room_id FROM rooms);

-- 3. Booking mồ côi — sau bước 2, không còn contract nào trỏ tới các booking_id này
DELETE FROM bookings WHERE room_id NOT IN (SELECT room_id FROM rooms);

-- 4. Review mồ côi (toàn bộ 8/8 review hiện tại trỏ tới room_id cũ)
DELETE FROM reviews WHERE room_id NOT IN (SELECT room_id FROM rooms);

-- 5. Yêu cầu bảo trì mồ côi
DELETE FROM maintenance_requests WHERE room_id NOT IN (SELECT room_id FROM rooms);

-- 6. Tài sản phòng mồ côi (toàn bộ 44/44 hiện tại là rác)
DELETE FROM room_assets WHERE room_id NOT IN (SELECT room_id FROM rooms);

-- 7. Chỉ số điện/nước mồ côi
DELETE FROM service_readings WHERE room_id NOT IN (SELECT room_id FROM rooms);

-- 8. Cấu hình giá điện/nước mồ côi (landlord_id không còn tồn tại)
DELETE FROM utility_configs WHERE landlord_id NOT IN (SELECT user_id FROM users);

-- 9. Tin đã lưu mồ côi (listing cũ không còn tồn tại)
DELETE FROM saved_listings WHERE listing_id NOT IN (SELECT listing_id FROM room_listings);

-- 10. Thông báo mồ côi (user đã bị xóa)
DELETE FROM notifications WHERE user_id NOT IN (SELECT user_id FROM users);

-- 11. Lịch sử thanh toán (tiền thật) — KHÔNG xóa, chỉ gỡ tham chiếu listing_id đã chết
--     để không còn orphan, nhưng vẫn giữ nguyên bản ghi amount/status/payment_type cho mục đích kế toán
UPDATE listing_payments
SET listing_id = NULL
WHERE listing_id IS NOT NULL AND listing_id NOT IN (SELECT listing_id FROM room_listings);

COMMIT;

-- =====================================================================
-- PHẦN TÙY CHỌN — xóa hẳn 2 bảng không còn được code nào dùng tới.
-- Không nằm trong transaction trên vì DROP TABLE là thay đổi cấu trúc,
-- tự quyết định chạy riêng nếu chắc chắn không cần giữ lại.
-- =====================================================================
-- DROP TABLE IF EXISTS market_insights;   -- 0 dòng, không có code nào tham chiếu
-- DROP TABLE IF EXISTS roommate_matches;  -- 0 dòng, không có code nào tham chiếu
