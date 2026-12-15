-- Khiếu nại của người thuê đối với chủ trọ (admin xem và xử lý).
CREATE TABLE IF NOT EXISTS landlord_complaints (
    complaint_id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id INT NOT NULL,
    landlord_id INT NOT NULL,
    contract_id INT NULL,
    reason VARCHAR(40) NOT NULL,
    description TEXT NULL,
    evidence_urls LONGTEXT NULL,
    status ENUM('pending', 'resolved', 'dismissed') NOT NULL DEFAULT 'pending',
    admin_notes TEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    resolved_at DATETIME NULL,
    KEY idx_landlord_complaints_status (status),
    KEY idx_landlord_complaints_tenant (tenant_id, created_at),
    FOREIGN KEY (tenant_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (landlord_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (contract_id) REFERENCES contracts(contract_id) ON DELETE SET NULL
);
