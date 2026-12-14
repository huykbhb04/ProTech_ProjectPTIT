// "Search around a ward": where the ward is, and which listings are around it.
import { core, metersBetween, searchPlaces, splitAddress } from './geocodeAddress.js';

// Wide enough to cover a city from any of its wards, narrow enough to leave other cities out.
export const NEAR_METERS = 20000;

// "Ha Noi", "Hanoi" and "Thành phố Hà Nội" are one place.
const plain = name => core(name).replace(/\s/g, '');

// Some new wards have no boundary in OpenStreetMap, so their office stands in for them.
export const geocodeWard = async ({ ward, province }, { fetchImpl = fetch, signal } = {}) => {
    const options = { fetchImpl, signal };
    const city = province.replace(/^(Thành phố|Tỉnh)\s+/, '');
    const inProvince = ({ properties }) => {
        const recorded = [properties.city, properties.state].filter(Boolean);
        return !recorded.length || recorded.some(value => plain(value).includes(plain(city)));
    };
    const full = ward.toLowerCase();
    // The name must not go on: "Phường Tân Sơn" is not "Phường Tân Sơn Nhất".
    const namesWard = name => {
        const text = (name || '').toLowerCase();
        const end = text.indexOf(full) + full.length;
        return text.includes(full) && !/^(\d|\s+[\p{L}\d])/u.test(text.slice(end));
    };

    const found = async (query, tag, pick) => pick((await searchPlaces(query, { tag }, options)).filter(inProvince));
    const byName = places => places.find(place => place.properties.name?.toLowerCase() === full)
        ?? places.find(place => namesWard(place.properties.name));

    const place = await found(`${ward} ${city}`, undefined, byName)
        ?? await found(`Ủy ban nhân dân ${ward} ${city}`, undefined, byName)
        // Many new wards carry the name of an older district or ward in the same spot.
        ?? await found(`${ward.replace(/^(Phường|Xã|Đặc khu)\s+/, '')} ${city}`, 'boundary',
            places => places.find(match => core(match.properties.name) === core(ward)));
    return place ? { lat: place.lat, lng: place.lng } : null;
};

const pinOf = ({ coordinates }) => {
    try {
        const pin = typeof coordinates === 'string' ? JSON.parse(coordinates) : coordinates;
        return Number.isFinite(Number(pin?.lat)) && pin?.lat !== null ? { lat: Number(pin.lat), lng: Number(pin.lng) } : null;
    } catch {
        return null;
    }
};

// The listings around the chosen ward, each with `inWard` and `distance` (metres, or null).
export const listingsAround = (listings, { ward, province, center }) => listings.flatMap(item => {
    const written = splitAddress(item.address || '');
    const sameProvince = plain(written.province) === plain(province);
    const inWard = sameProvince && Boolean(written.ward) && core(written.ward) === core(ward);
    const pin = center && pinOf(item);
    const distance = pin ? metersBetween(center, pin) : null;
    const around = inWard || (distance === null ? sameProvince : distance <= NEAR_METERS);
    return around ? [{ ...item, inWard, distance }] : [];
});

export const byCloseness = (a, b) => Number(b.inWard) - Number(a.inWard)
    || (a.distance ?? Infinity) - (b.distance ?? Infinity) || 0;
