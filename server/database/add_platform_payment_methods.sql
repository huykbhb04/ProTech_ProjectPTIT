-- Phương thức thanh toán mà admin cho phép chủ trọ dùng để trả tiền cho hệ thống (nạp ví).
-- Chạy từng câu một (Railway chỉ chạy được một câu mỗi lần).

CREATE TABLE IF NOT EXISTS platform_payment_methods (
    method_id INT AUTO_INCREMENT PRIMARY KEY,
    provider ENUM('vietqr', 'vnpay', 'momo') NOT NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(255) NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

INSERT INTO platform_payment_methods (provider, name, description, sort_order)
SELECT * FROM (
    SELECT 'vietqr' AS provider, 'Chuyển khoản QR (SePay)' AS name, 'Quét mã VietQR bằng app ngân hàng, tiền vào ví sau vài giây.' AS description, 1 AS sort_order
    UNION ALL SELECT 'vnpay', 'VNPay', 'Thanh toán bằng thẻ ATM nội địa, thẻ quốc tế hoặc QR qua cổng VNPay.', 2
    UNION ALL SELECT 'momo', 'Ví MoMo', 'Thanh toán bằng ví MoMo.', 3
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM platform_payment_methods);
