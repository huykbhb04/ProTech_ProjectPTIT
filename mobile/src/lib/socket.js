import { io } from 'socket.io-client';

import { API_URL } from './config';

let socket;
let socketToken;

export const connectChat = token => {
    if (socket && socketToken !== token) disconnectChat();
    if (!socket && token) {
        socketToken = token;
        socket = io(API_URL.replace(/\/api$/, ''), { auth: { token }, transports: ['websocket'] });
    }
    return socket;
};

export const disconnectChat = () => {
    socket?.disconnect();
    socket = null;
    socketToken = null;
};
