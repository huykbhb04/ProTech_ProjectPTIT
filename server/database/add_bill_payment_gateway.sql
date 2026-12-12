-- Thêm thanh toán hóa đơn tự động qua VietQR/VNPay/MoMo (bill_payment_intents),
-- tương tự wallet_topups nhưng cho luồng trả tiền thuê, hỗ trợ trả gộp nhiều hóa đơn 1 lần.

ALTER TABLE bills MODIFY payment_method ENUM('cash','transfer','qr','vnpay','momo') DEFAULT 'transfer';

CREATE TABLE IF NOT EXISTS bill_payment_intents (
    intent_id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id INT NOT NULL,
    bill_ids JSON NOT NULL,
    method ENUM('vietqr','vnpay','momo') NOT NULL DEFAULT 'vietqr',
    amount DECIMAL(12,2) NOT NULL,
    reference_code VARCHAR(64) NOT NULL UNIQUE,
    status ENUM('pending','matched','credited','expired','failed') NOT NULL DEFAULT 'pending',
    matched_bank_ref VARCHAR(255) NULL,
    matched_description VARCHAR(255) NULL,
    matched_at DATETIME NULL,
    credited_at DATETIME NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NULL,
    FOREIGN KEY (tenant_id) REFERENCES users(user_id),
    INDEX idx_bill_payment_intents_status (status),
    INDEX idx_bill_payment_intents_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
