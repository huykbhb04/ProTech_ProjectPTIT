export const isRenterRole = role => role === 'tenant' || role === 'guest';

// Same short form as the website's room cards.
export const formatPrice = price => {
    const value = Number(price || 0);
    if (!value) return 'Liên hệ';
    if (value >= 1000000) return `${(value / 1000000).toFixed(1).replace(/\.0$/, '')}tr`;
    return `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;
};

const plain = text => String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd');

export const searchListings = (listings, query) => {
    const needle = plain(query).trim();
    if (!needle) return listings;
    return listings.filter(item =>
        [item.title, item.building_name, item.address].some(field => plain(field).includes(needle)));
};

// Uploads are usually full Cloudinary URLs; a bare path is a file on the backend.
export const assetUrl = (url, apiUrl) => {
    if (!url) return null;
    if (/^(https?:|data:)/.test(url)) return url;
    return `${apiUrl.replace(/\/api$/, '')}${url}`;
};

const AREAS = {
    small: area => area < 20,
    medium: area => area >= 20 && area <= 30,
    large: area => area > 30,
};

export const filterListings = (listings, { maxPrice, area } = {}) => listings.filter(item =>
    (!maxPrice || Number(item.rent_price || 0) <= maxPrice)
    && (!AREAS[area] || AREAS[area](Number(item.area || 0))));
