/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
    apiKey: 'AIzaSyBb8jAYx7p7Hx-pdc6CVJQI3pwiMvFc-fs',
    authDomain: 'smart-proptech-ptit.firebaseapp.com',
    databaseURL: 'https://smart-proptech-ptit-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'smart-proptech-ptit',
    storageBucket: 'smart-proptech-ptit.firebasestorage.app',
    messagingSenderId: '152507407281',
    appId: '1:152507407281:web:b0dbc935790301df1b7b90',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
    const title = payload.notification?.title || 'Smart PropTech';
    const options = {
        body: payload.notification?.body || 'Bạn có thông báo mới.',
        icon: '/favicon.ico',
        data: payload.data || {},
    };
    self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(clients.openWindow('/'));
});
