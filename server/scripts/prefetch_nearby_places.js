// Looks up the places around every building with an active listing and saves them,
// so visitors do not depend on the free map services being up at that moment.
// Already saved spots are skipped; run it again to pick up the ones that failed.
//   node scripts/prefetch_nearby_places.js
require('dotenv').config({ quiet: true });
const db = require('../src/config/database');
const { createNearbyFinder } = require('../src/utils/nearbyPlaces');

const PAUSE_MS = 10000;

const run = async () => {
    const [buildings] = await db.query(`
        SELECT DISTINCT b.building_id, b.name, b.coordinates
        FROM room_listings rl
        JOIN rooms r ON r.room_id = rl.room_id
        JOIN buildings b ON b.building_id = r.building_id
        WHERE rl.status = 'active' AND r.status = 'available' AND (rl.expires_at IS NULL OR rl.expires_at > NOW())
          AND b.coordinates IS NOT NULL
        ORDER BY b.building_id`);

    const find = createNearbyFinder();
    let failures = 0;
    let inARow = 0;
    for (const building of buildings) {
        const { lat, lng } = typeof building.coordinates === 'string' ? JSON.parse(building.coordinates) : building.coordinates;
        const started = Date.now();
        try {
            const { places } = await find({ lat: Number(lat), lng: Number(lng) });
            inARow = 0;
            console.log(`OK    ${building.name}: ${places.length} places`);
        } catch (error) {
            failures += 1;
            inARow += 1;
            console.log(`FAIL  ${building.name}: ${error.message}`);
            // Asking a service that is refusing us only keeps us blocked longer.
            if (inARow === 3) {
                console.log('The map services are not answering. Try again later.');
                break;
            }
        }
        // A saved answer comes back at once and needs no pause.
        if (Date.now() - started > 500) await new Promise(resolve => setTimeout(resolve, PAUSE_MS));
    }
    process.exitCode = failures ? 1 : 0;
};

run()
    .catch(error => { console.error(error.message); process.exitCode = 1; })
    .finally(() => db.end());
