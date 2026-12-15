-- Lịch sử mọi thay đổi điểm uy tín của chủ trọ (trừ điểm, hồi điểm tự động, admin chỉnh tay).
-- Railway chỉ chạy được từng câu một; file này chỉ có một câu.

CREATE TABLE IF NOT EXISTS reputation_logs (
    log_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    change_points INT NOT NULL,
    score_after INT NOT NULL,
    source ENUM('complaint', 'report', 'dispute', 'verification', 'auto_recovery', 'admin_adjust') NOT NULL,
    reason VARCHAR(255) NOT NULL,
    ref_id INT NULL,
    admin_id INT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    KEY idx_reputation_logs_user (user_id, created_at),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);
