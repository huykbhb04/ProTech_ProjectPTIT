// Schools, hospitals, shops and banks around a room, from OpenStreetMap data.
// The map services are free and shared: they can be busy, and they block callers who ask too often.
// So each spot is looked up once, kept on disk, and only refreshed after a month.
const fs = require('fs/promises');
const path = require('path');

const RADIUS_METERS = 2000;
const WALK_METERS_PER_MINUTE = 80;
const FRESH_MS = 30 * 24 * 60 * 60 * 1000;
// Overpass returns everything in one request. Photon is the stand-in when it is busy.
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const PHOTON_URL = 'https://photon.komoot.io/reverse';
const PHOTON_LIMIT = 50; // the most one search returns
const HEADERS = { 'User-Agent': 'nearby-places/1.0' };
// Not .json: nodemon would restart the server every time a result is saved.
const CACHE_DIR = path.join(__dirname, '../../.cache/nearby');

const CATEGORIES = {
    school: ['amenity:school', 'amenity:kindergarten', 'amenity:college', 'amenity:university'],
    hospital: ['amenity:hospital'],
    market: ['amenity:marketplace', 'shop:supermarket'],
    convenience: ['shop:convenience'],
    pharmacy: ['amenity:pharmacy'],
    bank: ['amenity:bank'],
};
const CATEGORY_OF = Object.fromEntries(Object.entries(CATEGORIES).flatMap(([category, tags]) => tags.map(tag => [tag, category])));

// Straight-line distance in metres.
const distanceBetween = (a, b) => {
    const rad = value => value * Math.PI / 180;
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
        + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
};

const toPlaces = (points, origin) => {
    const found = [];
    for (const { id, lat, lng, name, tag } of points) {
        const category = CATEGORY_OF[tag];
        if (!category || !name || lat == null || lng == null) continue;

        const distance = Math.round(distanceBetween(origin, { lat, lng }));
        if (distance > RADIUS_METERS) continue;
        found.push({
            id, category, name, lat, lng, distance,
            walkMinutes: Math.max(1, Math.ceil(distance / WALK_METERS_PER_MINUTE)),
        });
    }

    // The same place is often mapped both as a point and as a building outline.
    return found
        .sort((a, b) => a.distance - b.distance)
        .filter((place, index) => !found.slice(0, index).some(other => other.category === place.category
            && other.name === place.name && distanceBetween(other, place) < 100));
};

const fetchJson = async (fetchImpl, url, options, timeout) => {
    const response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
};

const askOverpass = async (origin, fetchImpl) => {
    const values = key => Object.keys(CATEGORY_OF).filter(tag => tag.startsWith(`${key}:`)).map(tag => tag.split(':')[1]).join('|');
    const around = `(around:${RADIUS_METERS},${origin.lat},${origin.lng})`;
    const query = `[out:json][timeout:15];(`
        + `nwr${around}[amenity~"^(${values('amenity')})$"][name];`
        + `nwr${around}[shop~"^(${values('shop')})$"][name];`
        + `);out center tags;`;
    const body = await fetchJson(fetchImpl, OVERPASS_URL, {
        method: 'POST',
        headers: { ...HEADERS, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: query }).toString(),
    }, 20000);
    // Overpass answers 200 with a remark when the query ran out of time or memory.
    if (body.remark && /runtime error/i.test(body.remark)) throw new Error(body.remark);

    // Areas carry their position in `center`.
    const points = body.elements.map(({ type, id, lat, lon, center, tags = {} }) => ({
        id: `${type[0].toUpperCase()}${id}`,
        lat: lat ?? center?.lat,
        lng: lon ?? center?.lon,
        name: tags['name:vi'] || tags.name,
        tag: CATEGORY_OF[`amenity:${tags.amenity}`] ? `amenity:${tags.amenity}` : `shop:${tags.shop}`,
    }));
    return { places: toPlaces(points, origin), more: [] };
};

const askPhoton = async (origin, fetchImpl) => {
    const points = [];
    const more = [];
    // One request at a time: a burst gets the whole address blocked.
    for (const [category, tags] of Object.entries(CATEGORIES)) {
        const url = new URL(PHOTON_URL);
        url.search = new URLSearchParams({ lat: origin.lat, lon: origin.lng, radius: RADIUS_METERS / 1000, limit: PHOTON_LIMIT, lang: 'default' });
        for (const tag of tags) url.searchParams.append('osm_tag', tag);

        const { features = [] } = await fetchJson(fetchImpl, url.toString(), { headers: HEADERS }, 8000);
        if (features.length >= PHOTON_LIMIT) more.push(category);
        points.push(...features.map(({ properties = {}, geometry }) => ({
            id: `${properties.osm_type}${properties.osm_id}`,
            lat: geometry?.coordinates?.[1],
            lng: geometry?.coordinates?.[0],
            name: properties.name,
            tag: `${properties.osm_key}:${properties.osm_value}`,
        })));
    }
    return { places: toPlaces(points, origin), more };
};

const createNearbyFinder = ({ fetchImpl = fetch, cacheDir = CACHE_DIR, now = Date.now } = {}) => {
    const running = new Map();

    const lookUp = async (origin, file) => {
        const saved = await fs.readFile(file, 'utf8').then(JSON.parse).catch(() => null);
        if (saved && now() - saved.savedAt < FRESH_MS) return saved.result;

        try {
            const result = await askOverpass(origin, fetchImpl).catch(() => askPhoton(origin, fetchImpl));
            // A result that cannot be saved is still worth showing.
            await fs.mkdir(cacheDir, { recursive: true })
                .then(() => fs.writeFile(file, JSON.stringify({ savedAt: now(), result })))
                .catch(error => console.error('[Nearby] could not save the result:', error.message));
            return result;
        } catch (error) {
            if (saved) return saved.result;
            throw error;
        }
    };

    return (origin) => {
        const key = `${origin.lat.toFixed(5)}_${origin.lng.toFixed(5)}`;
        if (!running.has(key)) {
            running.set(key, lookUp(origin, path.join(cacheDir, `${key}.cache`)).finally(() => running.delete(key)));
        }
        return running.get(key);
    };
};

module.exports = { RADIUS_METERS, toPlaces, createNearbyFinder };
