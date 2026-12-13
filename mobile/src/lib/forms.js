const two = number => String(number).padStart(2, '0');
const iso = date => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

// "5/1/2003" -> "2003-01-05"; anything that is not a real date gives ''.
export const parseViDate = text => {
    const match = String(text || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) return '';
    const [, day, month, year] = match.map(Number);
    const date = new Date(year, month - 1, day);
    return date.getMonth() === month - 1 && date.getDate() === day ? iso(date) : '';
};

export const toViDate = value => {
    const [year, month, day] = String(value || '').slice(0, 10).split('-');
    return day ? `${day}/${month}/${year}` : '';
};

export const addMonths = (value, months) => {
    const [year, month, day] = value.split('-').map(Number);
    const lastDay = new Date(year, month - 1 + months + 1, 0).getDate();
    return iso(new Date(year, month - 1 + months, Math.min(day, lastDay)));
};

export const contractSections = content => {
    let parsed = content;
    if (typeof content === 'string') {
        try { parsed = JSON.parse(content); } catch { return []; }
    }
    if (Array.isArray(parsed?.sections)) return parsed.sections;
    if (Array.isArray(parsed?.terms)) return parsed.terms.map(body => ({ heading: '', body: String(body) }));
    // Older contracts stored a flat { key: text } object.
    return Object.entries(parsed?.terms || {}).map(([key, body]) => ({ heading: key.replace(/_/g, ' '), body: String(body) }));
};

// Same {{placeholders}} the server fills, so a draft reads as it will once signed.
export const fillContract = (sections, values) => {
    const fill = text => String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => String(values[key] || '……'));
    return sections.map(section => ({ heading: fill(section.heading), body: fill(section.body) }));
};

export const signaturePath = points => {
    const drawn = points.length === 1 ? [points[0], [points[0][0] + 0.1, points[0][1]]] : points;
    return drawn.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
};
