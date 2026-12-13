import { useEffect, useRef } from 'react';

import { useAuth } from '../context/auth';
import { connectChat } from './socket';

// Calls back on new messages, and again after a reconnect so nothing is missed.
export function useChatEvents(onChange) {
    const { getToken } = useAuth();
    const latest = useRef(onChange);
    latest.current = onChange;

    useEffect(() => {
        const socket = connectChat(getToken());
        if (!socket) return undefined;
        const handle = message => latest.current(message);
        const reconnected = () => latest.current(null);
        socket.on('message:new', handle);
        socket.io.on('reconnect', reconnected);
        return () => {
            socket.off('message:new', handle);
            socket.io.off('reconnect', reconnected);
        };
    }, [getToken]);
}
