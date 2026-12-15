const {
    isReady,
    getFirestore,
    getDatabase,
    getMessaging,
    getAuth,
} = require('../config/firebaseAdmin');
const { FieldValue: FirestoreFieldValue } = require('firebase-admin/firestore');

const FieldValue = () => FirestoreFieldValue;

// ==================== Custom Token Auth ====================

async function createCustomToken(userId, role) {
    const auth = getAuth();
    if (!auth) throw new Error('Firebase Admin chưa được cấu hình.');
    return auth.createCustomToken(String(userId), { role: role || 'guest' });
}

// ==================== FCM Token Storage & Push ====================

async function saveFcmToken(userId, token, deviceInfo = {}) {
    const db = getFirestore();
    if (!db || !token) return false;
    const tokenDocId = Buffer.from(token).toString('base64url').slice(0, 120);
    await db
        .collection('fcm_tokens')
        .doc(String(userId))
        .collection('tokens')
        .doc(tokenDocId)
        .set({
            token,
            user_agent: String(deviceInfo.userAgent || '').slice(0, 300),
            updated_at: FieldValue().serverTimestamp(),
        }, { merge: true });
    return true;
}

async function removeFcmToken(userId, token) {
    const db = getFirestore();
    if (!db || !token) return false;
    const tokenDocId = Buffer.from(token).toString('base64url').slice(0, 120);
    await db
        .collection('fcm_tokens')
        .doc(String(userId))
        .collection('tokens')
        .doc(tokenDocId)
        .delete();
    return true;
}

async function sendPushToUser(userId, { title, body, type = 'info', data = {} }) {
    const db = getFirestore();
    const messaging = getMessaging();
    if (!db || !messaging) return { sent: 0, failed: 0 };

    const snap = await db
        .collection('fcm_tokens')
        .doc(String(userId))
        .collection('tokens')
        .get();

    if (snap.empty) return { sent: 0, failed: 0 };

    const tokenDocs = snap.docs
        .map(doc => ({ ref: doc.ref, token: doc.data()?.token }))
        .filter(item => Boolean(item.token));

    if (!tokenDocs.length) return { sent: 0, failed: 0 };

    const stringData = Object.entries({ type, ...data }).reduce((acc, [k, v]) => {
        if (v !== undefined && v !== null) acc[k] = String(v);
        return acc;
    }, {});

    const response = await messaging.sendEachForMulticast({
        tokens: tokenDocs.map(item => item.token),
        notification: {
            title: String(title || 'Smart PropTech'),
            body: String(body || ''),
        },
        data: stringData,
        webpush: {
            notification: {
                title: String(title || 'Smart PropTech'),
                body: String(body || ''),
                icon: '/favicon.ico',
            },
        },
    });

    // Clean up expired / unregistered tokens.
    const invalidCodes = new Set([
        'messaging/registration-token-not-registered',
        'messaging/invalid-registration-token',
    ]);
    await Promise.all(response.responses.map(async (res, idx) => {
        if (!res.success && invalidCodes.has(res.error?.code)) {
            await tokenDocs[idx].ref.delete().catch(() => {});
        }
    }));

    return { sent: response.successCount, failed: response.failureCount };
}

// ==================== Notifications (Firestore) ====================

async function syncNotification(userId, { notiId, title, body, type }) {
    const db = getFirestore();
    if (!db || !userId || !notiId) return;

    const uid = String(userId);
    const batch = db.batch();

    const itemRef = db.collection('notifications').doc(uid).collection('items').doc(String(notiId));
    batch.set(itemRef, {
        noti_id: Number(notiId),
        user_id: Number(userId),
        title: String(title || ''),
        body: String(body || ''),
        type: String(type || 'info'),
        is_read: false,
        created_at: FieldValue().serverTimestamp(),
    });

    const metaRef = db.collection('notification_meta').doc(uid);
    batch.set(metaRef, {
        unread_count: FieldValue().increment(1),
        updated_at: FieldValue().serverTimestamp(),
    }, { merge: true });

    await batch.commit();

    // Fire-and-forget web push notification.
    sendPushToUser(userId, { title, body, type, data: { noti_id: notiId } }).catch((err) => {
        console.error('[FirebaseService] Push send failed:', err.message);
    });
}

// Báo cho trình duyệt của các người dùng này tải lại số việc cần xử lý trên thanh bên.
// Dùng lại tài liệu notification_meta (client đã được phép đọc) thay vì thêm collection mới.
async function signalSidebarCounts(userIds = []) {
    const db = getFirestore();
    const ids = [...new Set(userIds.filter(Boolean).map(String))];
    if (!db || !ids.length) return;

    const batch = db.batch();
    ids.forEach((uid) => {
        batch.set(db.collection('notification_meta').doc(uid), {
            counts_updated_at: FieldValue().serverTimestamp(),
        }, { merge: true });
    });
    await batch.commit();
}

async function markNotificationRead(userId, notiId) {
    const db = getFirestore();
    if (!db || !userId || !notiId) return;

    const uid = String(userId);
    const itemRef = db.collection('notifications').doc(uid).collection('items').doc(String(notiId));
    const metaRef = db.collection('notification_meta').doc(uid);

    await db.runTransaction(async (tx) => {
        const snap = await tx.get(itemRef);
        if (!snap.exists || snap.data()?.is_read === true) return;
        tx.update(itemRef, { is_read: true, read_at: FieldValue().serverTimestamp() });
        const metaSnap = await tx.get(metaRef);
        const current = Number(metaSnap.data()?.unread_count || 0);
        tx.set(metaRef, {
            unread_count: Math.max(0, current - 1),
            updated_at: FieldValue().serverTimestamp(),
        }, { merge: true });
    });
}

async function markAllNotificationsRead(userId) {
    const db = getFirestore();
    if (!db || !userId) return;

    const uid = String(userId);
    const unreadSnap = await db
        .collection('notifications')
        .doc(uid)
        .collection('items')
        .where('is_read', '==', false)
        .limit(400)
        .get();

    const batch = db.batch();
    unreadSnap.docs.forEach((doc) => {
        batch.update(doc.ref, { is_read: true, read_at: FieldValue().serverTimestamp() });
    });
    batch.set(db.collection('notification_meta').doc(uid), {
        unread_count: 0,
        updated_at: FieldValue().serverTimestamp(),
    }, { merge: true });

    await batch.commit();
}

// ==================== Chat Messages & Read State (Firestore) ====================

async function syncMessage(conversationId, message, participantIds = [], senderId = null) {
    const db = getFirestore();
    if (!db || !conversationId || !message?.message_id) return;

    const cid = String(conversationId);
    const mid = String(message.message_id);
    const batch = db.batch();

    const msgRef = db.collection('conversations').doc(cid).collection('messages').doc(mid);
    batch.set(msgRef, {
        message_id: Number(message.message_id),
        conversation_id: Number(conversationId),
        sender_id: message.sender_id != null ? Number(message.sender_id) : null,
        kind: message.kind || 'text',
        body: String(message.body || ''),
        attachment_url: message.attachment_url || null,
        attachment_name: message.attachment_name || null,
        attachment_size: message.attachment_size != null ? Number(message.attachment_size) : null,
        attachment_mime: message.attachment_mime || null,
        client_message_id: message.client_message_id || null,
        created_at: message.created_at || new Date().toISOString(),
        synced_at: FieldValue().serverTimestamp(),
    }, { merge: true });

    const convUpdate = {
        conversation_id: Number(conversationId),
        participant_ids: participantIds.map(Number),
        last_message: {
            message_id: Number(message.message_id),
            sender_id: message.sender_id != null ? Number(message.sender_id) : null,
            body: String(message.body || '').slice(0, 300),
            created_at: message.created_at || new Date().toISOString(),
        },
        updated_at: FieldValue().serverTimestamp(),
    };

    const unreadUpdates = {};
    for (const pid of participantIds) {
        if (Number(pid) !== Number(senderId)) {
            unreadUpdates[`unread_counts.${pid}`] = FieldValue().increment(1);
        }
    }

    const convRef = db.collection('conversations').doc(cid);
    batch.set(convRef, convUpdate, { merge: true });
    if (Object.keys(unreadUpdates).length > 0) {
        batch.update(convRef, unreadUpdates);
    }

    await batch.commit();
}

async function syncConversationRead(conversationId, userId, messageId = null) {
    const db = getFirestore();
    if (!db || !conversationId || !userId) return;

    const cid = String(conversationId);
    const convRef = db.collection('conversations').doc(cid);
    const payload = {
        [`read_state.${userId}`]: {
            last_read_message_id: messageId ? Number(messageId) : null,
            read_at: FieldValue().serverTimestamp(),
        },
        [`unread_counts.${userId}`]: 0,
        updated_at: FieldValue().serverTimestamp(),
    };

    // Use set+merge safely for nested map fields
    await convRef.set({
        read_state: {
            [String(userId)]: {
                last_read_message_id: messageId ? Number(messageId) : null,
                read_at: FieldValue().serverTimestamp(),
            },
        },
        unread_counts: {
            [String(userId)]: 0,
        },
        updated_at: FieldValue().serverTimestamp(),
    }, { merge: true }).catch(() => convRef.update(payload));
}

// ==================== Presence Helper (Realtime Database) ====================

async function getUserPresence(userId) {
    const rtdb = getDatabase();
    if (!rtdb || !userId) return null;
    const snap = await rtdb.ref(`presence/${userId}`).once('value');
    return snap.val() || null;
}

module.exports = {
    isReady,
    createCustomToken,
    saveFcmToken,
    removeFcmToken,
    sendPushToUser,
    syncNotification,
    signalSidebarCounts,
    markNotificationRead,
    markAllNotificationsRead,
    syncMessage,
    syncConversationRead,
    getUserPresence,
};
