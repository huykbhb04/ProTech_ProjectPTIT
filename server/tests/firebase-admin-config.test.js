'use strict';

// The Firebase key comes from FIREBASE_SERVICE_ACCOUNT_JSON on hosts where the
// key file is not deployed, and from the file otherwise.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let used;
function stubModule(request, exports) {
    const filename = require.resolve(request);
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
}
stubModule('firebase-admin/app', {
    initializeApp: (options) => { used = options; return { options }; },
    getApps: () => [],
    getApp: () => null,
    cert: (serviceAccount) => serviceAccount,
});
for (const name of ['firestore', 'database', 'messaging', 'auth']) stubModule(`firebase-admin/${name}`, {});

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-config-'));
const keyFile = path.join(folder, 'key.json');
fs.writeFileSync(keyFile, JSON.stringify({ project_id: 'from-file' }));
test.after(() => fs.rmSync(folder, { recursive: true, force: true }));

function start(env) {
    used = undefined;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
    delete process.env.FIREBASE_DATABASE_URL;
    Object.assign(process.env, env);
    delete require.cache[require.resolve('../src/config/firebaseAdmin')];
    const logged = [];
    const originals = { log: console.log, warn: console.warn, error: console.error };
    console.log = console.warn = console.error = (...args) => logged.push(args.join(' '));
    try {
        const ready = require('../src/config/firebaseAdmin').isReady();
        return { ready, logged: logged.join('\n') };
    } finally {
        Object.assign(console, originals);
    }
}

test('the variable is used when there is no key file', () => {
    const { ready } = start({
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: 'from-env' }),
        FIREBASE_SERVICE_ACCOUNT_PATH: path.join(folder, 'missing.json'),
        FIREBASE_DATABASE_URL: 'https://example.firebaseio.test',
    });
    assert.equal(ready, true);
    assert.equal(used.credential.project_id, 'from-env');
    assert.equal(used.databaseURL, 'https://example.firebaseio.test');
});

test('without the variable the key file is read as before', () => {
    const { ready } = start({ FIREBASE_SERVICE_ACCOUNT_PATH: keyFile });
    assert.equal(ready, true);
    assert.equal(used.credential.project_id, 'from-file');
});

test('a broken variable disables Firebase without printing any of the key', () => {
    const { ready, logged } = start({ FIREBASE_SERVICE_ACCOUNT_JSON: 'PRIVATE-KEY-MATERIAL {' });
    assert.equal(ready, false);
    assert.match(logged, /FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON/);
    assert.doesNotMatch(logged, /PRIVATE-KEY/);
});
