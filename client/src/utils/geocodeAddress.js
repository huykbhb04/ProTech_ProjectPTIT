// Turns a Vietnamese address into map coordinates, using OpenStreetMap data (Photon).
// The whole address as one query matches all sorts of things, so it is narrowed level
// by level (district, then ward, then street or house) and every answer is checked.
const SEARCH_URL = 'https://photon.komoot.io/api/';
const TIMEOUT_MS = 8000;

// "Phường Mộ Lao" and "Mỗ Lao" are the same place.
export const core = (name = '') => name
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/^(thanh pho|tinh|quan|huyen|thi xa|thi tran|phuong|xa|duong|pho)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();

export const metersBetween = (a, b) => {
    const rad = value => value * Math.PI / 180;
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
        + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
};

const toPoint = ({ geometry, properties }) => ({
    lat: geometry.coordinates[1],
    lng: geometry.coordinates[0],
    properties,
});

// The service blocks callers who ask too much, so answers are remembered.
const answers = new WeakMap();

export const searchPlaces = async (query, { near, tag }, { fetchImpl, signal }) => {
    const url = new URL(SEARCH_URL);
    url.searchParams.set('q', query);
    // Without this the names follow the browser's language: "Ha Dong District".
    url.searchParams.set('lang', 'default');
    url.searchParams.set('limit', '10');
    if (tag) url.searchParams.set('osm_tag', tag);
    if (near) {
        url.searchParams.set('lat', near.lat);
        url.searchParams.set('lon', near.lng);
    }

    const known = answers.get(fetchImpl) ?? new Map();
    answers.set(fetchImpl, known);
    const key = url.toString();
    if (known.has(key)) return known.get(key);

    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, TIMEOUT_MS);
    signal?.addEventListener('abort', abort);
    try {
        const response = await fetchImpl(key, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const places = ((await response.json()).features || []).map(toPoint);
        known.set(key, places);
        return places;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
    }
};

export const geocodeAddress = async (address, { fetchImpl = fetch, signal } = {}) => {
    const { street = '', ward = '', district = '', province = '' } = address;
    if (!province) return null;
    const options = { fetchImpl, signal };
    const city = province.replace(/^(Thành phố|Tỉnh)\s+/, '');
    const named = name => place => core(place.properties.name) === core(name);

    // Several provinces have a district of the same name. A lone answer is trusted even if
    // its province differs: merged provinces are recorded under their new name.
    const inProvince = ({ properties }) => [properties.city, properties.state].some(value => value && core(value).includes(core(city)));
    const pick = places => {
        const matches = places.filter(named(district || province));
        return matches.find(inProvince)
            ?? matches.find(({ properties }) => !properties.city && !properties.state)
            ?? (matches.length === 1 ? matches[0] : undefined);
    };

    // Numbered districts only show up as boundaries; some places have no boundary at all.
    // These searches may throw: that tells "service down" from "not found".
    const query = district ? `${district} ${city}` : city;
    const anchor = pick(await searchPlaces(query, { tag: 'boundary' }, options)) ?? pick(await searchPlaces(query, {}, options));
    if (!anchor) return null;

    let best = { lat: anchor.lat, lng: anchor.lng, level: district ? 'district' : 'province' };
    const closest = async (query, searchOptions, matches, within) => {
        try {
            const results = await searchPlaces(query, searchOptions, options);
            return results.find(place => matches(place) && metersBetween(searchOptions.near, place) <= within);
        } catch (error) {
            if (signal?.aborted) throw error;
            return undefined; // keep what is already known
        }
    };

    let near = anchor;
    if (ward) {
        const match = await closest(ward, { near: anchor }, named(ward), 15000);
        if (match) {
            near = match;
            best = { lat: match.lat, lng: match.lng, level: 'ward' };
        }
    }

    // "Số 10 ngõ 5 Trần Phú, ..." is house 10 on "ngõ 5 Trần Phú".
    const [, number, rest] = street.split(',')[0].trim().match(/^(?:số\s+)?(\d+[\p{L}\d/-]*)?\s*(.*)$/iu);
    if (!rest) return best;
    const reach = best.level === 'ward' ? 5000 : 10000;
    const onStreet = name => place => core(place.properties.street) === core(name);

    if (number) {
        const match = await closest(`${number} ${rest}`, { near },
            place => place.properties.housenumber === number && onStreet(rest)(place), reach);
        if (match) return { lat: match.lat, lng: match.lng, level: 'house' };
    }

    // An alley that is not mapped still has its main street.
    const mainStreet = rest.replace(/^(?:(?:ngõ|ngách|hẻm|kiệt)\s+[\d/]+\s+)+/iu, '');
    for (const name of new Set([rest, mainStreet])) {
        const match = await closest(name, { near, tag: 'highway' }, named(name), reach);
        if (match) return { lat: match.lat, lng: match.lng, level: 'street' };
    }
    return best;
};

// Buildings keep one line of text. This reads the parts back, with or without
// their titles ("Quận", "TP."), so that an existing building can be pinned again.
export const splitAddress = (address = '') => {
    const parts = address.split(',').map(part => part.trim()).filter(Boolean);
    const take = pattern => {
        const index = parts.findIndex(part => pattern.test(part));
        return index < 0 ? '' : parts.splice(index, 1)[0];
    };
    const ward = take(/^(phường|xã|thị trấn)\s/i);
    let district = take(/^(quận|huyện|thị xã)\s/i);
    let province = take(/^(tỉnh\s|thành phố\s|tp[.\s])/i);
    // A second "Thành phố" is a city inside the first, like Thủ Đức.
    if (province && !district) district = take(/^thành phố\s/i);
    // Untitled addresses end with "..., district, city".
    if (!province && parts.length > 1) province = parts.pop();
    if (!district && parts.length > 1) district = parts.pop();

    province = province.replace(/^tp\.?\s*hcm$/i, 'Thành phố Hồ Chí Minh').replace(/^tp\.?\s*/i, 'Thành phố ');
    return { street: parts.join(', '), ward, district, province };
};
