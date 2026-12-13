// Brings listings made before the prices were tied together back to their room's prices.
// Shows what would change; add --apply to write it.
//   node scripts/sync-listing-prices.js
//   node scripts/sync-listing-prices.js --apply
require('dotenv').config({ quiet: true });
const db = require('../src/config/database');
const { listingPrices } = require('../src/utils/contractPrices');

const run = async () => {
    const apply = process.argv.includes('--apply');
    const [rows] = await db.query(`
        SELECT rl.listing_id, rl.title,
               rl.electricity_price AS listed_electricity, rl.water_price AS listed_water, rl.service_price AS listed_service,
               r.electricity_price, r.water_price, r.service_price
        FROM room_listings rl JOIN rooms r ON r.room_id = rl.room_id
        ORDER BY rl.listing_id`);

    let changed = 0;
    for (const row of rows) {
        const changes = Object.entries(listingPrices(row))
            .filter(([column, price]) => Number(row[column.replace(/^(\w+)_price$/, 'listed_$1')]) !== price);
        if (!changes.length) continue;
        changed += 1;
        console.log(`#${row.listing_id} ${row.title}: ${changes
            .map(([column, price]) => `${column} ${Number(row[column.replace(/^(\w+)_price$/, 'listed_$1')])} -> ${price}`).join(', ')}`);
        if (apply) {
            await db.query(
                `UPDATE room_listings SET ${changes.map(([column]) => `${column} = ?`).join(', ')} WHERE listing_id = ?`,
                [...changes.map(([, price]) => price), row.listing_id]
            );
        }
    }
    console.log(`${changed} of ${rows.length} listings ${apply ? 'updated' : 'would change (run again with --apply)'}`);
};

run().then(() => process.exit(0)).catch(error => { console.error(error.message); process.exit(1); });
