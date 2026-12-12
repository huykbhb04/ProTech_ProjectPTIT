import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { toast } from 'react-hot-toast';
import { isFirebaseConfigured } from '../../services/firebase';
import {
    ensureFirebaseAuth,
    logoutFirebase,
    registerFcmToken,
    startPresence,
} from '../../services/firebaseClientService';

// Mounts once globally inside Redux Provider: authenticates Firebase via Custom Token,
// tracks Realtime Database online/last_seen presence, and registers Web Push (FCM).
const FirebaseBridge = () => {
    const user = useSelector((state) => state.auth?.user);
    const userId = user?.user_id || user?.id || null;
    const prevUserIdRef = useRef(null);

    useEffect(() => {
        if (!isFirebaseConfigured) return undefined;

        if (!userId) {
            if (prevUserIdRef.current) {
                logoutFirebase(prevUserIdRef.current);
                prevUserIdRef.current = null;
            }
            return undefined;
        }

        prevUserIdRef.current = userId;
        let active = true;
        let stopPresenceFn = null;

        (async () => {
            const authed = await ensureFirebaseAuth(userId);
            if (!active || !authed) return;

            stopPresenceFn = startPresence(userId);

            registerFcmToken((payload) => {
                const title = payload?.notification?.title || 'Thông báo mới';
                const body = payload?.notification?.body || '';
                toast(`${title}${body ? `: ${body}` : ''}`);
            }).catch(() => {});
        })();

        return () => {
            active = false;
            if (stopPresenceFn) stopPresenceFn();
        };
    }, [userId]);

    return null;
};

export default FirebaseBridge;
