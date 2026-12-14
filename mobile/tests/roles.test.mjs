import test from 'node:test';
import assert from 'node:assert/strict';

import { canFindRoommates, canSaveListings, TAB_NAMES, tabsFor } from '../src/lib/roles.js';

test('a guest gets the website guest menu', () => {
    assert.deepEqual(tabsFor('guest'), ['discover', 'bookings', 'roommates', 'messages', 'saved', 'account']);
});

test('a tenant gets the website tenant menu', () => {
    assert.deepEqual(tabsFor('tenant'), ['home', 'my-contract', 'bills', 'discover', 'account']);
});

test('saving listings and finding roommates are for guests only', () => {
    assert.equal(canSaveListings('guest'), true);
    assert.equal(canSaveListings('tenant'), false);
    assert.equal(canFindRoommates('guest'), true);
    // The server answers 403 to a tenant here.
    assert.equal(canFindRoommates('tenant'), false);
});

test('every screen a menu names is a known tab', () => {
    for (const role of ['guest', 'tenant']) {
        assert.deepEqual(tabsFor(role).filter(name => !TAB_NAMES.includes(name)), []);
    }
});
