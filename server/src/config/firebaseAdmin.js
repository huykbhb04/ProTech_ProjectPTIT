const path = require('path');
const fs = require('fs');
const { initializeApp, getApps, getApp: getExistingApp, cert } = require('firebase-admin/app');
const { getFirestore: getFirestoreForApp } = require('firebase-admin/firestore');
const { getDatabase: getDatabaseForApp } = require('firebase-admin/database');
const { getMessaging: getMessagingForApp } = require('firebase-admin/messaging');
const { getAuth: getAuthForApp } = require('firebase-admin/auth');

let app = null;
let initialized = false;
let initError = null;

// The key file is not deployed (it is in .gitignore), so hosts such as Railway
// pass its content in FIREBASE_SERVICE_ACCOUNT_JSON instead.
function loadServiceAccount() {
    const inline = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
    if (inline) {
        try {
            return JSON.parse(inline);
        } catch {
            // The parser's own message quotes the input, which is a private key.
            throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON');
        }
    }

    const rawPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './firebase-service-account.json';
    const resolvedPath = path.isAbsolute(rawPath)
        ? rawPath
        : path.resolve(__dirname, '../..', rawPath);

    if (!fs.existsSync(resolvedPath)) {
        console.warn(`[FirebaseAdmin] Service account file not found at ${resolvedPath}. Firebase features disabled.`);
        return null;
    }
    return JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
}

function initFirebaseAdmin() {
    if (initialized) return app;
    initialized = true;

    try {
        const serviceAccount = loadServiceAccount();
        if (!serviceAccount) return null;

        const databaseURL = process.env.FIREBASE_DATABASE_URL || undefined;

        app = getApps().length
            ? getExistingApp()
            : initializeApp({
                credential: cert(serviceAccount),
                ...(databaseURL ? { databaseURL } : {}),
            });

        console.log('[FirebaseAdmin] Initialized successfully.');
        return app;
    } catch (error) {
        initError = error;
        console.error('[FirebaseAdmin] Initialization failed:', error.message);
        return null;
    }
}

const getApp = () => initFirebaseAdmin();

const isReady = () => Boolean(getApp());

const getFirestore = () => {
    const instance = getApp();
    return instance ? getFirestoreForApp(instance) : null;
};

const getDatabase = () => {
    const instance = getApp();
    return instance ? getDatabaseForApp(instance) : null;
};

const getMessaging = () => {
    const instance = getApp();
    return instance ? getMessagingForApp(instance) : null;
};

const getAuth = () => {
    const instance = getApp();
    return instance ? getAuthForApp(instance) : null;
};

module.exports = {
    isReady,
    getFirestore,
    getDatabase,
    getMessaging,
    getAuth,
    getInitError: () => initError,
};
