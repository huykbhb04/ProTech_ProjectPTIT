-- Phase 6: private tenant messaging and persisted AI conversations.
-- Target: XAMPP/phpMyAdmin database `phongtro`.
-- This migration is rerunnable. It also consolidates duplicate Phase 6 conversations
-- before installing the uniqueness constraints used by the backend.

USE phongtro;

CREATE TABLE IF NOT EXISTS conversations (
    conversation_id INT AUTO_INCREMENT PRIMARY KEY,
    kind ENUM('direct', 'ai') NOT NULL,
    match_user_a_id INT NULL,
    match_user_b_id INT NULL,
    ai_user_id INT NULL,
    last_message_preview VARCHAR(255) NULL,
    last_message_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (match_user_a_id) REFERENCES users(user_id) ON DELETE SET NULL,
    FOREIGN KEY (match_user_b_id) REFERENCES users(user_id) ON DELETE SET NULL,
    FOREIGN KEY (ai_user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    UNIQUE KEY uq_conversations_direct_pair (kind, match_user_a_id, match_user_b_id),
    UNIQUE KEY uq_conversations_ai_user (kind, ai_user_id),
    INDEX idx_conversations_kind_last (kind, last_message_at)
);

SET @has_ai_user_id := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversations' AND COLUMN_NAME = 'ai_user_id'
);
SET @sql := IF(
    @has_ai_user_id = 0,
    'ALTER TABLE conversations ADD COLUMN ai_user_id INT NULL AFTER match_user_b_id',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id INT NOT NULL,
    user_id INT NOT NULL,
    last_read_message_id BIGINT NULL,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (conversation_id, user_id),
    FOREIGN KEY (conversation_id) REFERENCES conversations(conversation_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_conversation_members_user (user_id, conversation_id)
);

CREATE TABLE IF NOT EXISTS messages (
    message_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT NOT NULL,
    sender_id INT NULL,
    kind ENUM('text', 'system', 'ai') NOT NULL DEFAULT 'text',
    body TEXT NOT NULL,
    client_message_id VARCHAR(100) NULL,
    reply_to_message_id BIGINT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(conversation_id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(user_id) ON DELETE SET NULL,
    UNIQUE KEY uq_messages_client_id (conversation_id, sender_id, client_message_id),
    UNIQUE KEY uq_messages_ai_reply (reply_to_message_id),
    INDEX idx_messages_conversation_time (conversation_id, message_id),
    INDEX idx_messages_sender (sender_id, message_id)
);

SET @has_reply_to_message_id := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'reply_to_message_id'
);
SET @sql := IF(
    @has_reply_to_message_id = 0,
    'ALTER TABLE messages ADD COLUMN reply_to_message_id BIGINT NULL AFTER client_message_id',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Direct pairs are grouped by their normalized IDs below, so legacy reversed pairs
-- can be consolidated before any update would collide with a unique index.

-- Tie every legacy AI conversation to its sole tenant member.
UPDATE conversations c
JOIN (
    SELECT conversation_id, MIN(user_id) AS user_id
    FROM conversation_members
    GROUP BY conversation_id
) member ON member.conversation_id = c.conversation_id
SET c.ai_user_id = member.user_id
WHERE c.kind = 'ai' AND c.ai_user_id IS NULL;

DROP TEMPORARY TABLE IF EXISTS phase6_conversation_merge;
CREATE TEMPORARY TABLE phase6_conversation_merge (
    duplicate_id INT PRIMARY KEY,
    canonical_id INT NOT NULL,
    INDEX idx_phase6_merge_canonical (canonical_id)
);

INSERT INTO phase6_conversation_merge (duplicate_id, canonical_id)
SELECT c.conversation_id, grouped.canonical_id
FROM conversations c
JOIN (
    SELECT LEAST(match_user_a_id, match_user_b_id) AS normalized_a,
           GREATEST(match_user_a_id, match_user_b_id) AS normalized_b,
           MIN(conversation_id) AS canonical_id
    FROM conversations
    WHERE kind = 'direct' AND match_user_a_id IS NOT NULL AND match_user_b_id IS NOT NULL
    GROUP BY LEAST(match_user_a_id, match_user_b_id), GREATEST(match_user_a_id, match_user_b_id)
    HAVING COUNT(*) > 1
) grouped ON grouped.normalized_a = LEAST(c.match_user_a_id, c.match_user_b_id)
         AND grouped.normalized_b = GREATEST(c.match_user_a_id, c.match_user_b_id)
WHERE c.kind = 'direct' AND c.conversation_id <> grouped.canonical_id;

INSERT IGNORE INTO phase6_conversation_merge (duplicate_id, canonical_id)
SELECT c.conversation_id, grouped.canonical_id
FROM conversations c
JOIN (
    SELECT ai_user_id, MIN(conversation_id) AS canonical_id
    FROM conversations
    WHERE kind = 'ai' AND ai_user_id IS NOT NULL
    GROUP BY ai_user_id
    HAVING COUNT(*) > 1
) grouped ON grouped.ai_user_id = c.ai_user_id
WHERE c.kind = 'ai' AND c.conversation_id <> grouped.canonical_id;

-- A retried client message may exist in both legacy duplicates. Keep the canonical copy.
DELETE duplicate_message
FROM messages duplicate_message
JOIN phase6_conversation_merge merge_map ON merge_map.duplicate_id = duplicate_message.conversation_id
JOIN messages canonical_message
  ON canonical_message.conversation_id = merge_map.canonical_id
 AND canonical_message.sender_id = duplicate_message.sender_id
 AND canonical_message.client_message_id = duplicate_message.client_message_id
WHERE duplicate_message.client_message_id IS NOT NULL;

-- Preserve the highest read cursor for every member while consolidating conversations.
INSERT INTO conversation_members (conversation_id, user_id, last_read_message_id, joined_at)
SELECT merge_map.canonical_id, member.user_id, MAX(member.last_read_message_id), MIN(member.joined_at)
FROM phase6_conversation_merge merge_map
JOIN conversation_members member ON member.conversation_id = merge_map.duplicate_id
GROUP BY merge_map.canonical_id, member.user_id
ON DUPLICATE KEY UPDATE
    last_read_message_id = CASE
        WHEN VALUES(last_read_message_id) IS NULL THEN last_read_message_id
        WHEN last_read_message_id IS NULL THEN VALUES(last_read_message_id)
        ELSE GREATEST(last_read_message_id, VALUES(last_read_message_id))
    END,
    joined_at = LEAST(joined_at, VALUES(joined_at));

UPDATE messages message
JOIN phase6_conversation_merge merge_map ON merge_map.duplicate_id = message.conversation_id
SET message.conversation_id = merge_map.canonical_id;

DELETE conversation
FROM conversations conversation
JOIN phase6_conversation_merge merge_map ON merge_map.duplicate_id = conversation.conversation_id;

DROP TEMPORARY TABLE phase6_conversation_merge;

-- Normalize each surviving direct pair from values materialized before the update.
-- This avoids MySQL's left-to-right single-table assignment semantics.
DROP TEMPORARY TABLE IF EXISTS phase6_normalized_pairs;
CREATE TEMPORARY TABLE phase6_normalized_pairs (
    conversation_id INT PRIMARY KEY,
    normalized_a INT NOT NULL,
    normalized_b INT NOT NULL
);
INSERT INTO phase6_normalized_pairs (conversation_id, normalized_a, normalized_b)
SELECT conversation_id,
       LEAST(match_user_a_id, match_user_b_id),
       GREATEST(match_user_a_id, match_user_b_id)
FROM conversations
WHERE kind = 'direct' AND match_user_a_id IS NOT NULL AND match_user_b_id IS NOT NULL;
UPDATE conversations conversation
JOIN phase6_normalized_pairs normalized ON normalized.conversation_id = conversation.conversation_id
SET conversation.match_user_a_id = normalized.normalized_a,
    conversation.match_user_b_id = normalized.normalized_b;
DROP TEMPORARY TABLE phase6_normalized_pairs;

-- Backfill a deterministic request link for legacy AI responses where possible.
UPDATE messages assistant
JOIN (
    SELECT links.assistant_id, links.request_id
    FROM (
        SELECT candidate.message_id AS assistant_id, MAX(request.message_id) AS request_id
        FROM messages candidate
        JOIN messages request
          ON request.conversation_id = candidate.conversation_id
         AND request.sender_id IS NOT NULL
         AND request.message_id < candidate.message_id
        WHERE candidate.kind = 'ai' AND candidate.reply_to_message_id IS NULL
        GROUP BY candidate.message_id
    ) links
) calculated ON calculated.assistant_id = assistant.message_id
SET assistant.reply_to_message_id = calculated.request_id
WHERE assistant.reply_to_message_id IS NULL;

-- If legacy data contains multiple AI answers for one request, retain the first.
DELETE later_reply
FROM messages first_reply
JOIN messages later_reply
  ON later_reply.reply_to_message_id = first_reply.reply_to_message_id
 AND later_reply.message_id > first_reply.message_id
WHERE first_reply.reply_to_message_id IS NOT NULL;

-- Refresh conversation previews after any consolidation.
UPDATE conversations conversation
LEFT JOIN (
    SELECT message.conversation_id, message.body, message.created_at
    FROM messages message
    LEFT JOIN messages newer
      ON newer.conversation_id = message.conversation_id
     AND newer.message_id > message.message_id
    WHERE newer.message_id IS NULL
) latest ON latest.conversation_id = conversation.conversation_id
SET conversation.last_message_preview = LEFT(latest.body, 255),
    conversation.last_message_at = latest.created_at
WHERE latest.conversation_id IS NOT NULL;

-- Replace the old non-unique direct-pair helper index, if present.
SET @has_old_direct_index := (
    SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversations'
      AND INDEX_NAME = 'idx_conversations_direct_pair'
);
SET @sql := IF(
    @has_old_direct_index > 0,
    'ALTER TABLE conversations DROP INDEX idx_conversations_direct_pair',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_direct_unique := (
    SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversations'
      AND INDEX_NAME = 'uq_conversations_direct_pair' AND NON_UNIQUE = 0
);
SET @sql := IF(
    @has_direct_unique = 0,
    'ALTER TABLE conversations ADD UNIQUE KEY uq_conversations_direct_pair (kind, match_user_a_id, match_user_b_id)',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_ai_unique := (
    SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversations'
      AND INDEX_NAME = 'uq_conversations_ai_user' AND NON_UNIQUE = 0
);
SET @sql := IF(
    @has_ai_unique = 0,
    'ALTER TABLE conversations ADD UNIQUE KEY uq_conversations_ai_user (kind, ai_user_id)',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_ai_reply_unique := (
    SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages'
      AND INDEX_NAME = 'uq_messages_ai_reply' AND NON_UNIQUE = 0
);
SET @sql := IF(
    @has_ai_reply_unique = 0,
    'ALTER TABLE messages ADD UNIQUE KEY uq_messages_ai_reply (reply_to_message_id)',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_ai_user_fk := (
    SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversations'
      AND COLUMN_NAME = 'ai_user_id' AND REFERENCED_TABLE_NAME = 'users'
      AND REFERENCED_COLUMN_NAME = 'user_id'
);
SET @sql := IF(
    @has_ai_user_fk = 0,
    'ALTER TABLE conversations ADD CONSTRAINT fk_conversations_ai_user FOREIGN KEY (ai_user_id) REFERENCES users(user_id) ON DELETE CASCADE',
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_message_type := (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications'
      AND COLUMN_NAME = 'type' AND COLUMN_TYPE LIKE '%message%'
);
SET @notification_type := (
    SELECT COLUMN_TYPE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications'
      AND COLUMN_NAME = 'type'
    LIMIT 1
);
SET @sql := IF(
    @has_message_type = 0 AND @notification_type IS NOT NULL,
    CONCAT('ALTER TABLE notifications MODIFY COLUMN type ', REPLACE(@notification_type, ')', ',''message'')'), ' NOT NULL'),
    'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
