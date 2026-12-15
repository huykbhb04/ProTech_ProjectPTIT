-- Mức độ nghiêm trọng và số điểm uy tín đã trừ khi admin duyệt khiếu nại của người thuê.
-- Chạy SAU add_landlord_complaints.sql. Railway chỉ chạy được từng câu một.

ALTER TABLE landlord_complaints ADD COLUMN severity ENUM('minor', 'moderate', 'serious', 'critical') NULL AFTER status;

ALTER TABLE landlord_complaints ADD COLUMN penalty_points INT NOT NULL DEFAULT 0 AFTER severity;
