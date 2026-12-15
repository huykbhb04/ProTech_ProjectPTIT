import { signInWithCustomToken, signOut } from 'firebase/auth';
import {
    collection,
    doc,
    limit,
    onSnapshot,
    orderBy,
    query,
} from 'firebase/firestore';
import {
    onDisconnect,
    onValue,
    ref,
    remove,
    serverTimestamp,
    set,
} from 'firebase/database';
import { getToken, onMessage } from 'firebase/messaging';
import api from './api';
import {
    FIREBASE_VAPID_KEY,
    firebaseAuth,
    firestoreDb,
    getFirebaseMessaging,
    isFirebaseConfigured,
    realtimeDb,
} from './firebase';

let authPromise = null;
let lastAuthedUserId = null;
let currentFcmToken = null;

// Authenticates the browser with Firebase Auth using a custom token minted by our Node server.
export async function ensureFirebaseAuth(userId) {
    if (!isFirebaseConfigured || !firebaseAuth || !userId) return false;
    if (firebaseAuth.currentUser?.uid === String(userId)) return true;
    if (authPromise && lastAuthedUserId === String(userId)) return authPromise;

    lastAuthedUserId = String(userId);
    authPromise = (async () => {
        try {
            const { data } = await api.post('/firebase/token');
            if (!data?.customToken) return false;
            await signInWithCustomToken(firebaseAuth, data.customToken);
            return true;
        } catch (err) {
            console.warn('[Firebase] Custom token auth skipped:', err.message);
            return false;
        } finally {
            authPromise = null;
        }
    })();

    return authPromise;
}

export async function logoutFirebase(userId) {
    try {
        if (currentFcmToken) {
            await api.delete('/firebase/fcm-token', { data: { token: currentFcmToken } }).catch(() => {});
            currentFcmToken = null;
        }
        if (userId && realtimeDb) {
            await set(ref(realtimeDb, `presence/${userId}`), {
                online: false,
                last_seen: serverTimestamp(),
            }).catch(() => {});
        }
        if (firebaseAuth?.currentUser) {
            await signOut(firebaseAuth).catch(() => {});
        }
    } catch {
        // Ignore cleanup errors on logout.
    }
}

// ==================== Presence (Realtime Database) ====================

export function startPresence(userId) {
    if (!realtimeDb || !userId) return () => {};
    const connectedRef = ref(realtimeDb, '.info/connected');
    const userStatusRef = ref(realtimeDb, `presence/${userId}`);

    const unsubscribe = onValue(connectedRef, (snap) => {
        if (snap.val() !== true) return;
        onDisconnect(userStatusRef).set({
            online: false,
            last_seen: serverTimestamp(),
        }).then(() => {
            set(userStatusRef, {
                online: true,
                last_seen: serverTimestamp(),
            }).catch(() => {});
        }).catch(() => {});
    });

    return () => {
        unsubscribe();
        set(userStatusRef, {
            online: false,
            last_seen: serverTimestamp(),
        }).catch(() => {});
    };
}

export function subscribePresence(userId, callback) {
    if (!realtimeDb || !userId) return () => {};
    return onValue(ref(realtimeDb, `presence/${userId}`), (snap) => {
        callback(snap.val() || { online: false, last_seen: null });
    });
}

// ==================== Typing Indicator (Realtime Database) ====================

export function setTyping(conversationId, userId, isTyping) {
    if (!realtimeDb || !conversationId || !userId) return;
    const typingRef = ref(realtimeDb, `typing/${conversationId}/${userId}`);
    if (isTyping) {
        onDisconnect(typingRef).remove().catch(() => {});
        set(typingRef, { typing: true, updated_at: serverTimestamp() }).catch(() => {});
    } else {
        remove(typingRef).catch(() => {});
    }
}

export function subscribeTyping(conversationId, otherUserId, callback) {
    if (!realtimeDb || !conversationId || !otherUserId) return () => {};
    return onValue(ref(realtimeDb, `typing/${conversationId}/${otherUserId}`), (snap) => {
        callback(Boolean(snap.val()?.typing));
    });
}

// ==================== Notifications (Firestore) ====================

export function subscribeNotifications(userId, callback) {
    if (!firestoreDb || !userId) return () => {};
    const q = query(
        collection(firestoreDb, 'notifications', String(userId), 'items'),
        orderBy('created_at', 'desc'),
        limit(50)
    );
    return onSnapshot(q, (snapshot) => {
        const items = snapshot.docs.map((d) => {
            const data = d.data();
            const ts = data.created_at?.toDate ? data.created_at.toDate().toISOString() : new Date().toISOString();
            return {
                noti_id: data.noti_id || Number(d.id),
                user_id: data.user_id,
                title: data.title,
                body: data.body,
                type: data.type,
                is_read: data.is_read ? 1 : 0,
                created_at: ts,
            };
        });
        callback(items);
    }, (err) => {
        console.warn('[Firebase] Notification listener warning:', err.message);
    });
}

export function subscribeUnreadNotifications(userId, callback) {
    if (!firestoreDb || !userId) return () => {};
    return onSnapshot(doc(firestoreDb, 'notification_meta', String(userId)), (snap) => {
        callback(Number(snap.data()?.unread_count || 0));
    }, () => {});
}

// Báo mỗi khi server đẩy tín hiệu "số việc cần xử lý đã đổi" (cũng kích hoạt khi thông báo mới/đã đọc).
export function subscribeSidebarSignal(userId, callback) {
    if (!firestoreDb || !userId) return () => {};
    return onSnapshot(doc(firestoreDb, 'notification_meta', String(userId)), () => callback(), () => {});
}

// ==================== Chat Messages (Firestore) ====================

export function subscribeConversationMessages(conversationId, callback) {
    if (!firestoreDb || !conversationId) return () => {};
    const q = query(
        collection(firestoreDb, 'conversations', String(conversationId), 'messages'),
        orderBy('message_id', 'asc'),
        limit(100)
    );
    return onSnapshot(q, (snapshot) => {
        callback(snapshot.docs.map((d) => d.data()));
    }, () => {});
}

export function subscribeConversationMeta(conversationId, callback) {
    if (!firestoreDb || !conversationId) return () => {};
    return onSnapshot(doc(firestoreDb, 'conversations', String(conversationId)), (snap) => {
        callback(snap.val ? snap.val() : (snap.data() || null));
    }, () => {});
}

// ==================== Push Notification (FCM) ====================

export async function registerFcmToken(onForegroundMessage) {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
        return null;
    }
    if (!FIREBASE_VAPID_KEY) return null;

    const messaging = await getFirebaseMessaging();
    if (!messaging) return null;

    let permission = Notification.permission;
    if (permission === 'default') {
        permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') return null;

    try {
        const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
        const token = await getToken(messaging, {
            vapidKey: FIREBASE_VAPID_KEY,
            serviceWorkerRegistration: registration,
        });
        if (token) {
            currentFcmToken = token;
            await api.post('/firebase/fcm-token', { token });
        }
        if (typeof onForegroundMessage === 'function') {
            onMessage(messaging, onForegroundMessage);
        }
        return token;
    } catch (err) {
        console.warn('[Firebase] FCM registration failed:', err.message);
        return null;
    }
}
