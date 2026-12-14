// The map images behind every map in the app; change the source here.
// openstreetmap.org's own image server does not resolve on some networks, which left
// the maps grey. The German server draws the same data; it is meant for moderate use.
export const MAP_TILES = {
    url: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
};
