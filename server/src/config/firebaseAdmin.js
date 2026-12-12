const path = require('path');
const fs = require('fs');
const admin = require('firebase-admin');

let app = null;
let initialized = false;
let initError = null;

function initFirebaseAdmin() {
    if (initialized) return app;
    initialized = true;

    try {
        const rawPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './firebase-service-account.json';
        const resolvedPath = path.isAbsolute(rawPath)
            ? rawPath
            : path.resolve(__dirname, '../..', rawPath);

        if (!fs.existsSync(resolvedPath)) {
            console.warn(`[FirebaseAdmin] Service account file not found at ${resolvedPath}. Firebase features disabled.`);
            return null;
        }

        const serviceAccount = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
        const databaseURL = process.env.FIREBASE_DATABASE_URL || undefined;

        app = admin.apps.length
            ? admin.app()
            : admin.initializeApp({
                credential: admin.credential.cert(serviceAccount),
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
    return instance ? admin.firestore(instance) : null;
};

const getDatabase = () => {
    const instance = getApp();
    return instance ? admin.database(instance) : null;
};

const getMessaging = () => {
    const instance = getApp();
    return instance ? admin.messaging(instance) : null;
};

const getAuth = () => {
    const instance = getApp();
    return instance ? admin.auth(instance) : null;
};

module.exports = {
    admin,
    isReady,
    getFirestore,
    getDatabase,
    getMessaging,
    getAuth,
    getInitError: () => initError,
};
