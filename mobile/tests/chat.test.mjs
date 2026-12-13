import test from 'node:test';
import assert from 'node:assert/strict';

import { formatTime, parseRichText, roomIdFromLink } from '../src/lib/chat.js';

test('room links written by the assistant are recognised', () => {
    assert.equal(roomIdFromLink('/guest/room/213'), 213);
    assert.equal(roomIdFromLink('https://smartproptech.site/guest/room/7'), 7);
    assert.equal(roomIdFromLink('https://example.com'), null);
});

test('assistant markdown becomes text, bold and links', () => {
    assert.deepEqual(parseRichText('Xem **phòng A** tại [đây](/guest/room/5) nhé'), [
        { text: 'Xem ' },
        { text: 'phòng A', bold: true },
        { text: ' tại ' },
        { text: 'đây', link: '/guest/room/5' },
        { text: ' nhé' },
    ]);
    assert.deepEqual(parseRichText('## Gợi ý\n* một\n- hai'), [{ text: 'Gợi ý\n• một\n• hai' }]);
    assert.deepEqual(parseRichText(''), []);
});

test('chat times show the hour today and the date before that', () => {
    const now = new Date(2026, 11, 13, 20, 0);
    assert.equal(formatTime('2026-12-13 09:05:00', now), '09:05');
    assert.equal(formatTime('2026-12-01 09:05:00', now), '01/12 09:05');
    assert.equal(formatTime(null, now), '');
});
