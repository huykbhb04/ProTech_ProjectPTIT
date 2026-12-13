import { io } from 'socket.io-client';
import api from './api';

let socket;
let currentToken;

const getToken = () => {
    try { return JSON.parse(localStorage.getItem('user') || '{}').token || null; }
    catch { return null; }
};

const getSocketUrl = () => {
    if (typeof window === 'undefined') return undefined;
    if (['localhost', '127.0.0.1'].includes(window.location.hostname)) {
        return `http://${window.location.hostname}:3000`;
    }
    // In production the page is served by a static host, so the socket goes to
    // the same backend as the API calls.
    return api.defaults.baseURL.replace(/\/api$/, '');
};

const chatSocket = {
    connect() {
        const token = getToken();
        if (socket && currentToken !== token) this.disconnect();
        if (!token) return null;
        if (!socket) {
            currentToken = token;
            socket = io(getSocketUrl(), { auth: { token } });
        } else if (!socket.connected) socket.connect();
        return socket;
    },
    get() { return socket; },
    send(payload) {
        return new Promise((resolve, reject) => {
            if (!socket?.connected) return reject(new Error('Mất kết nối tin nhắn.'));
            socket.timeout(10000).emit('message:send', payload, (error, result) => {
                if (error) return reject(new Error('Chưa nhận được xác nhận gửi tin nhắn.'));
                if (!result?.ok) return reject(new Error(result?.message || 'Không gửi được tin nhắn.'));
                resolve(result.message);
            });
        });
    },
    read(payload) { socket?.emit('conversation:read', payload); },
    join(conversationId) { socket?.emit('conversation:join', { conversationId }); },
    on(event, handler) {
        const connection = socket;
        connection?.on(event, handler);
        return () => connection?.off(event, handler);
    },
    disconnect() { socket?.disconnect(); socket = null; currentToken = null; },
};

export default chatSocket;
