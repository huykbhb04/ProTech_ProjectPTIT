import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { createApi } from '../lib/api';
import { API_URL } from '../lib/config';
import { isRenterRole } from '../lib/listings';
import { disconnectChat } from '../lib/socket';
import { readSession, writeSession } from '../lib/storage';

const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
    const [session, setSession] = useState(null);
    const [ready, setReady] = useState(false);
    // The api client reads the token at request time, outside React rendering.
    const tokenRef = useRef(null);

    const value = useMemo(() => {
        const apply = async next => {
            tokenRef.current = next?.token || null;
            if (!next) disconnectChat();
            setSession(next);
            await writeSession(next);
        };
        const api = createApi({
            baseUrl: API_URL,
            getToken: () => tokenRef.current,
            onUnauthorized: () => apply(null),
        });
        return {
            api,
            getToken: () => tokenRef.current,
            signIn: async (email, password) => {
                const data = await api.request('/auth/login', {
                    method: 'POST',
                    body: { email: email.trim(), password },
                });
                if (!isRenterRole(data.user.role)) {
                    throw new Error('App dành cho người thuê. Chủ nhà và quản trị viên dùng trang web.');
                }
                await apply({ token: data.token, user: data.user });
            },
            register: async form => {
                const data = await api.request('/auth/register', { method: 'POST', body: form });
                await apply({ token: data.token, user: data.user });
            },
            updateUser: changes => {
                setSession(current => {
                    const next = current && { ...current, user: { ...current.user, ...changes } };
                    writeSession(next);
                    return next;
                });
            },
            signOut: () => apply(null),
        };
    }, []);

    useEffect(() => {
        readSession()
            .then(stored => {
                tokenRef.current = stored?.token || null;
                setSession(stored);
            })
            .catch(() => {})
            .finally(() => setReady(true));
    }, []);

    return (
        <AuthContext.Provider value={{ ...value, user: session?.user || null, ready }}>
            {children}
        </AuthContext.Provider>
    );
}
