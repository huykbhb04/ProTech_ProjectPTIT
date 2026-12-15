const db = require('../config/database');
const { scoreProfiles } = require('../utils/roommateMatching');
const RoommateVacancy = require('./roommateVacancyModel');

const normalizePair = (a, b) => [Math.min(Number(a), Number(b)), Math.max(Number(a), Number(b))];

function decodeProfile(row) {
    if (!row) return null;
    const lifestyle = typeof row.lifestyle_vector === 'string'
        ? JSON.parse(row.lifestyle_vector)
        : row.lifestyle_vector;
    return {
        ...row,
        budget_min: Number(row.budget_min),
        budget_max: Number(row.budget_max),
        lifestyle_vector: lifestyle,
    };
}

class Chat {
    static async isTenant(userId) {
        const [rows] = await db.execute("SELECT 1 FROM users WHERE user_id = ? AND role = 'tenant' LIMIT 1", [userId]);
        return rows.length > 0;
    }

    static async isGuest(userId) {
        const [rows] = await db.execute("SELECT 1 FROM users WHERE user_id = ? AND role = 'guest' LIMIT 1", [userId]);
        return rows.length > 0;
    }

    static async isLandlord(userId) {
        const [rows] = await db.execute("SELECT 1 FROM users WHERE user_id = ? AND role = 'landlord' LIMIT 1", [userId]);
        return rows.length > 0;
    }

    // A renter (tenant or guest still searching) may contact the landlord of any
    // room that landlord owns, and vice versa — this covers contact both before
    // and after booking (room page, booking list, contract), without requiring a
    // prior booking.
    static async canContactAboutRoom(tenantId, landlordId, roomId) {
        const [rows] = await db.execute(`
            SELECT 1
            FROM rooms r
            JOIN buildings b ON r.building_id = b.building_id
            JOIN users t ON t.user_id = ? AND t.role IN ('tenant', 'guest')
            JOIN users l ON l.user_id = ? AND l.role = 'landlord'
            WHERE r.room_id = ? AND b.landlord_id = l.user_id
            LIMIT 1`, [tenantId, landlordId, roomId]);
        return rows.length > 0;
    }

    static async areTenants(userIds) {
        if (!Array.isArray(userIds) || userIds.length !== 2 || userIds[0] === userIds[1]) return false;
        const [rows] = await db.execute("SELECT user_id FROM users WHERE user_id IN (?, ?) AND role = 'tenant'", userIds);
        return new Set(rows.map(row => Number(row.user_id))).size === 2;
    }

    // Roommate matching pairs up two guests who are still searching, or a guest and a
    // tenant whose room has a free place. Two tenants never match: both already have a room.
    static async areRoommateCandidates(userIds) {
        if (!Array.isArray(userIds) || userIds.length !== 2 || userIds[0] === userIds[1]) return false;
        const [rows] = await db.execute("SELECT user_id, role FROM users WHERE user_id IN (?, ?) AND role IN ('guest', 'tenant')", userIds);
        if (new Set(rows.map(row => Number(row.user_id))).size !== 2) return false;
        const tenants = rows.filter(row => row.role === 'tenant');
        if (tenants.length > 1) return false;
        if (!tenants.length) return true;
        return (await RoommateVacancy.getVacancies([tenants[0].user_id])).has(Number(tenants[0].user_id));
    }

    static async areVisibleMatches(userA, userB) {
        const [rows] = await db.execute(`
            SELECT user_id, budget_min, budget_max, lifestyle_vector, status
            FROM roommate_profiles
            WHERE user_id IN (?, ?)`, [userA, userB]);
        if (rows.length !== 2) return false;
        const profiles = new Map();
        try {
            for (const row of rows) profiles.set(Number(row.user_id), decodeProfile(row));
        } catch {
            return false;
        }
        const mine = profiles.get(Number(userA));
        const candidate = profiles.get(Number(userB));
        return Boolean(mine && candidate && mine.status === 'active' && candidate.status === 'active' && scoreProfiles(mine, candidate));
    }

    static async getOrCreateDirect(userA, userB, roomId = null) {
        const [a, b] = normalizePair(userA, userB);
        const [existing] = await db.execute(
            "SELECT conversation_id, room_id FROM conversations WHERE kind = 'direct' AND match_user_a_id = ? AND match_user_b_id = ? LIMIT 1",
            [a, b]
        );
        if (existing[0]) {
            if (roomId && !existing[0].room_id) {
                await db.execute('UPDATE conversations SET room_id = ? WHERE conversation_id = ?', [roomId, existing[0].conversation_id]);
            }
            return existing[0].conversation_id;
        }

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [conversation] = await connection.execute(
                "INSERT INTO conversations (kind, match_user_a_id, match_user_b_id, ai_user_id, room_id) VALUES ('direct', ?, ?, NULL, ?)",
                [a, b, roomId]
            );
            await connection.execute(
                'INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?), (?, ?)',
                [conversation.insertId, a, conversation.insertId, b]
            );
            await connection.commit();
            return conversation.insertId;
        } catch (error) {
            await connection.rollback();
            if (error.code === 'ER_DUP_ENTRY') {
                const [rows] = await db.execute(
                    "SELECT conversation_id FROM conversations WHERE kind = 'direct' AND match_user_a_id = ? AND match_user_b_id = ? LIMIT 1",
                    [a, b]
                );
                if (rows[0]) return rows[0].conversation_id;
            }
            throw error;
        } finally {
            connection.release();
        }
    }

    static async getOrCreateAi(userId) {
        const [existing] = await db.execute(
            "SELECT conversation_id FROM conversations WHERE kind = 'ai' AND ai_user_id = ? LIMIT 1",
            [userId]
        );
        if (existing[0]) return existing[0].conversation_id;

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [conversation] = await connection.execute(
                "INSERT INTO conversations (kind, ai_user_id) VALUES ('ai', ?)",
                [userId]
            );
            await connection.execute(
                'INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)',
                [conversation.insertId, userId]
            );
            await connection.commit();
            return conversation.insertId;
        } catch (error) {
            await connection.rollback();
            if (error.code === 'ER_DUP_ENTRY') {
                const [rows] = await db.execute(
                    "SELECT conversation_id FROM conversations WHERE kind = 'ai' AND ai_user_id = ? LIMIT 1",
                    [userId]
                );
                if (rows[0]) return rows[0].conversation_id;
            }
            throw error;
        } finally {
            connection.release();
        }
    }

    static async isMember(conversationId, userId) {
        const [rows] = await db.execute(
            'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ? LIMIT 1',
            [conversationId, userId]
        );
        return rows.length > 0;
    }

    static async getConversationForMember(conversationId, userId) {
        const [rows] = await db.execute(`
            SELECT c.conversation_id, c.kind
            FROM conversations c
            JOIN conversation_members cm ON cm.conversation_id = c.conversation_id
            WHERE c.conversation_id = ? AND cm.user_id = ?
            LIMIT 1`, [conversationId, userId]);
        return rows[0] || null;
    }

    static async getMemberIds(conversationId) {
        const [rows] = await db.execute(
            'SELECT user_id FROM conversation_members WHERE conversation_id = ? ORDER BY user_id',
            [conversationId]
        );
        return rows.map(row => Number(row.user_id));
    }

    static async listForUser(userId) {
        const [rows] = await db.execute(`
            SELECT c.conversation_id, c.kind, c.last_message_preview, c.last_message_at, c.updated_at,
                   other.user_id AS other_user_id, other.full_name AS other_name, other.avatar_url AS other_avatar,
                   (SELECT COUNT(*) FROM messages unread WHERE unread.conversation_id = c.conversation_id AND unread.message_id > COALESCE(mine.last_read_message_id, 0) AND (unread.sender_id IS NULL OR unread.sender_id <> ?)) AS unread_count,
                   r.room_id, r.room_number, r.base_price, r.area AS room_area, r.images AS room_images, r.status AS room_status,
                   b.name AS building_name, b.building_id,
                   EXISTS(
                       SELECT 1 FROM bookings bk
                       JOIN rooms br ON br.room_id = bk.room_id
                       JOIN buildings bb ON bb.building_id = br.building_id
                       WHERE bk.tenant_id = other.user_id AND bb.landlord_id = ?
                         AND bk.status IN ('pending', 'confirmed')
                   ) AS has_active_viewing
            FROM conversations c
            JOIN conversation_members mine ON mine.conversation_id = c.conversation_id AND mine.user_id = ?
            LEFT JOIN conversation_members other_member ON other_member.conversation_id = c.conversation_id AND other_member.user_id <> ?
            LEFT JOIN users other ON other.user_id = other_member.user_id
            LEFT JOIN rooms r ON r.room_id = c.room_id
            LEFT JOIN buildings b ON b.building_id = r.building_id
            ORDER BY COALESCE(c.last_message_at, c.updated_at) DESC`, [userId, userId, userId, userId]);
        return rows.map(row => {
            let roomImages = [];
            if (row.room_images) {
                try { roomImages = JSON.parse(row.room_images); } catch { roomImages = []; }
            }
            return {
                ...row,
                has_active_viewing: Boolean(row.has_active_viewing),
                room_images: roomImages,
            };
        });
    }

    static async listMessages(conversationId, userId, before = null, limit = 50) {
        const params = [userId, userId, conversationId];
        const cursor = before === null ? '' : ' AND m.message_id < ?';
        if (before !== null) params.push(before);
        // MySQL 8 rejects a number bound to LIMIT/OFFSET, so checked integers go into the SQL.
        const safeLimit = Math.max(parseInt(limit, 10) || 50, 1);
        const [rows] = await db.execute(`
            SELECT m.message_id, m.conversation_id, m.sender_id, m.kind, m.body,
                   m.attachment_url, m.attachment_name, m.attachment_size, m.attachment_mime,
                   m.client_message_id, m.reply_to_message_id, m.created_at,
                   u.full_name AS sender_name, u.avatar_url AS sender_avatar,
                   other_member.last_read_message_id AS other_last_read_message_id
            FROM messages m
            JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = ?
            LEFT JOIN conversation_members other_member ON other_member.conversation_id = m.conversation_id AND other_member.user_id <> ?
            LEFT JOIN users u ON u.user_id = m.sender_id
            WHERE m.conversation_id = ?${cursor}
            ORDER BY m.message_id DESC LIMIT ${safeLimit}`, params);
        return rows.reverse();
    }

    static async getMessageById(messageId) {
        const [rows] = await db.execute(`
            SELECT m.message_id, m.conversation_id, m.sender_id, m.kind, m.body,
                   m.attachment_url, m.attachment_name, m.attachment_size, m.attachment_mime,
                   m.client_message_id, m.reply_to_message_id, m.created_at,
                   u.full_name AS sender_name, u.avatar_url AS sender_avatar
            FROM messages m
            LEFT JOIN users u ON u.user_id = m.sender_id
            WHERE m.message_id = ?`, [messageId]);
        return rows[0] || null;
    }

    static async getMessageByClientId(conversationId, senderId, clientMessageId) {
        const [rows] = await db.execute(`
            SELECT m.message_id, m.conversation_id, m.sender_id, m.kind, m.body,
                   m.attachment_url, m.attachment_name, m.attachment_size, m.attachment_mime,
                   m.client_message_id, m.reply_to_message_id, m.created_at,
                   u.full_name AS sender_name, u.avatar_url AS sender_avatar
            FROM messages m
            LEFT JOIN users u ON u.user_id = m.sender_id
            WHERE m.conversation_id = ? AND m.sender_id = ? AND m.client_message_id = ?
            LIMIT 1`, [conversationId, senderId, clientMessageId]);
        return rows[0] || null;
    }

    static async createMessage(conversationId, senderId, body, kind = 'text', clientMessageId = null, attachment = null) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [member] = await connection.execute(
                'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ? LIMIT 1',
                [conversationId, senderId]
            );
            if (!member.length) throw Object.assign(new Error('Conversation access denied'), { statusCode: 403 });

            if (clientMessageId) {
                const [existing] = await connection.execute(
                    'SELECT message_id FROM messages WHERE conversation_id = ? AND sender_id = ? AND client_message_id = ? LIMIT 1',
                    [conversationId, senderId, clientMessageId]
                );
                if (existing[0]) {
                    await connection.rollback();
                    return { message: await this.getMessageById(existing[0].message_id), created: false };
                }
            }

            let result;
            try {
                [result] = await connection.execute(
                    `INSERT INTO messages (conversation_id, sender_id, kind, body, attachment_url, attachment_name, attachment_size, attachment_mime, client_message_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        conversationId, senderId, kind, body,
                        attachment?.url || null, attachment?.name || null, attachment?.size || null, attachment?.mime || null,
                        clientMessageId,
                    ]
                );
            } catch (error) {
                if (error.code === 'ER_DUP_ENTRY' && clientMessageId) {
                    await connection.rollback();
                    const message = await this.getMessageByClientId(conversationId, senderId, clientMessageId);
                    if (message) return { message, created: false };
                }
                throw error;
            }

            const preview = kind === 'image' ? '📷 Hình ảnh' : kind === 'file' ? `📎 ${body}` : body;
            await connection.execute(
                'UPDATE conversations SET last_message_preview = ?, last_message_at = NOW() WHERE conversation_id = ?',
                [preview.slice(0, 255), conversationId]
            );
            await connection.commit();
            return { message: await this.getMessageById(result.insertId), created: true };
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async getAssistantReply(replyToMessageId) {
        const [rows] = await db.execute(
            "SELECT message_id FROM messages WHERE kind = 'ai' AND reply_to_message_id = ? LIMIT 1",
            [replyToMessageId]
        );
        return rows[0] ? this.getMessageById(rows[0].message_id) : null;
    }

    static async createAssistantMessage(conversationId, userId, body, replyToMessageId) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [request] = await connection.execute(`
                SELECT m.message_id
                FROM messages m
                JOIN conversations c ON c.conversation_id = m.conversation_id AND c.kind = 'ai'
                JOIN conversation_members cm ON cm.conversation_id = c.conversation_id AND cm.user_id = ?
                WHERE m.message_id = ? AND m.conversation_id = ? AND m.sender_id = ? AND m.kind = 'text'
                LIMIT 1`, [userId, replyToMessageId, conversationId, userId]);
            if (!request.length) throw Object.assign(new Error('AI request message not found'), { statusCode: 404 });

            const [existing] = await connection.execute(
                "SELECT message_id FROM messages WHERE kind = 'ai' AND reply_to_message_id = ? LIMIT 1",
                [replyToMessageId]
            );
            if (existing[0]) {
                await connection.rollback();
                return { message: await this.getMessageById(existing[0].message_id), created: false };
            }

            let result;
            try {
                [result] = await connection.execute(
                    "INSERT INTO messages (conversation_id, sender_id, kind, body, reply_to_message_id) VALUES (?, NULL, 'ai', ?, ?)",
                    [conversationId, body, replyToMessageId]
                );
            } catch (error) {
                if (error.code === 'ER_DUP_ENTRY') {
                    await connection.rollback();
                    const message = await this.getAssistantReply(replyToMessageId);
                    if (message) return { message, created: false };
                }
                throw error;
            }

            await connection.execute(
                'UPDATE conversations SET last_message_preview = ?, last_message_at = NOW() WHERE conversation_id = ?',
                [body.slice(0, 255), conversationId]
            );
            await connection.commit();
            return { message: await this.getMessageById(result.insertId), created: true };
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async getAiHistoryBefore(conversationId, userId, beforeMessageId) {
        const [rows] = await db.execute(`
            SELECT history.sender_id, history.body
            FROM (
                SELECT m.message_id, m.sender_id, m.body
                FROM messages m
                JOIN conversations c ON c.conversation_id = m.conversation_id AND c.kind = 'ai'
                JOIN conversation_members cm ON cm.conversation_id = c.conversation_id AND cm.user_id = ?
                WHERE m.conversation_id = ? AND m.message_id < ? AND m.kind IN ('text', 'ai')
                ORDER BY m.message_id DESC
                LIMIT 20
            ) history
            ORDER BY history.message_id ASC`, [userId, conversationId, beforeMessageId]);
        return rows.map(message => ({
            role: message.sender_id === null ? 'model' : 'user',
            content: message.body,
        }));
    }

    static async markRead(conversationId, userId, messageId = null) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [members] = await connection.execute(
                'SELECT last_read_message_id FROM conversation_members WHERE conversation_id = ? AND user_id = ? FOR UPDATE',
                [conversationId, userId]
            );
            if (!members.length) {
                await connection.rollback();
                return false;
            }

            let targetMessageId = messageId;
            if (targetMessageId === null) {
                const [latest] = await connection.execute(
                    'SELECT MAX(message_id) AS message_id FROM messages WHERE conversation_id = ?',
                    [conversationId]
                );
                targetMessageId = latest[0]?.message_id ?? null;
            } else {
                const [messages] = await connection.execute(
                    'SELECT message_id FROM messages WHERE conversation_id = ? AND message_id = ? LIMIT 1',
                    [conversationId, targetMessageId]
                );
                if (!messages.length) {
                    await connection.rollback();
                    return false;
                }
            }

            if (targetMessageId !== null) {
                await connection.execute(`
                    UPDATE conversation_members
                    SET last_read_message_id = GREATEST(COALESCE(last_read_message_id, 0), ?)
                    WHERE conversation_id = ? AND user_id = ?`, [targetMessageId, conversationId, userId]);
            }
            await connection.commit();
            return true;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }
}

module.exports = Chat;
