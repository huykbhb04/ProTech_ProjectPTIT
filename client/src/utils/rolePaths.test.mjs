// run: node --test client/src/utils/rolePaths.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import { isRoomSeeker } from './rolePaths.js';

test('saving listings and finding roommates are offered to guests and visitors, not to tenants', () => {
    // A visitor still sees them and is asked to sign in.
    assert.equal(isRoomSeeker(null), true);
    assert.equal(isRoomSeeker({ role: 'guest' }), true);
    assert.equal(isRoomSeeker({ role: 'tenant' }), false);
    assert.equal(isRoomSeeker({ role: 'landlord' }), false);
});
