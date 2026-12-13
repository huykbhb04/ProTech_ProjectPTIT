// Who may open the realtime chat connection. The token keeps the role held at
// login, while signing a contract turns a guest into a tenant in the database.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const src = relative => path.join(__dirname, '..', 'src', relative);
const stub = (relative, exports) => {
    const filename = require.resolve(src(relative));
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

let storedRole;
stub('models/chatModel', {
    isTenant: async () => storedRole === 'tenant',
    isGuest: async () => storedRole === 'guest',
    isLandlord: async () => storedRole === 'landlord',
});
stub('middleware/ownershipMiddleware', { getUserId: user => user.user_id });
stub('services/chatMessageService', { setSocketServer() {}, roomForUser: id => `user:${id}`, sendDirectMessage() {} });

let authenticate;
require(src('realtime/chatSocket'))({ use: handler => { authenticate = handler; }, on() {} });

const connect = async (tokenRole, databaseRole) => {
    storedRole = databaseRole;
    const token = jwt.sign({ user_id: 7, role: tokenRole }, process.env.JWT_SECRET || 'secret');
    let outcome;
    await authenticate({ handshake: { auth: { token } } }, error => { outcome = error ? 'rejected' : 'accepted'; });
    return outcome;
};

test('a guest who became a tenant after logging in still gets realtime chat', async () => {
    assert.equal(await connect('guest', 'tenant'), 'accepted');
});

test('renters and landlords with an up to date role are accepted', async () => {
    assert.equal(await connect('tenant', 'tenant'), 'accepted');
    assert.equal(await connect('guest', 'guest'), 'accepted');
    assert.equal(await connect('landlord', 'landlord'), 'accepted');
});

test('a role cannot cross between renter and landlord, and admins stay out', async () => {
    assert.equal(await connect('landlord', 'tenant'), 'rejected');
    assert.equal(await connect('guest', 'landlord'), 'rejected');
    assert.equal(await connect('admin', 'admin'), 'rejected');
});
