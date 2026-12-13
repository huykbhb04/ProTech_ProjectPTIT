export const roomIdFromLink = link => {
    const match = String(link || '').match(/\/(?:guest|tenant)\/room\/(\d+)/);
    return match ? Number(match[1]) : null;
};

// The assistant answers in light markdown: headings, bullets, bold and links.
export const parseRichText = body => {
    const clean = String(body || '')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/^[*-]\s+/gm, '• ');
    const parts = [];
    const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
    let from = 0;
    for (const match of clean.matchAll(pattern)) {
        if (match.index > from) parts.push({ text: clean.slice(from, match.index) });
        parts.push(match[1] !== undefined ? { text: match[1], bold: true } : { text: match[2], link: match[3] });
        from = match.index + match[0].length;
    }
    if (from < clean.length) parts.push({ text: clean.slice(from) });
    return parts;
};

export const formatTime = (value, now = new Date()) => {
    if (!value) return '';
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return '';
    const two = number => String(number).padStart(2, '0');
    const time = `${two(date.getHours())}:${two(date.getMinutes())}`;
    return date.toDateString() === now.toDateString() ? time : `${two(date.getDate())}/${two(date.getMonth() + 1)} ${time}`;
};

export const newClientId = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
