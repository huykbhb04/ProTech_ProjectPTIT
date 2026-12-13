import api from '../services/api';

// Uploads are usually full Cloudinary URLs. A bare path is a file on the
// backend, which is a different host from the page.
export const assetUrl = (url) => {
    if (!url || /^(https?:|data:|blob:)/.test(url)) return url;
    const base = api.defaults.baseURL.replace(/\/api$/, '');
    // On the Vite dev server the API is proxied, but uploaded files are not.
    return `${base || 'http://127.0.0.1:3000'}${url}`;
};
