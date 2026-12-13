'use strict';

// MySQL 8.0.22+ fails a prepared statement that binds a number to LIMIT or OFFSET
// ("Incorrect arguments to mysqld_stmt_execute"). MariaDB accepts it, so a local
// XAMPP run does not show the problem.

const test = require('node:test');
const assert = require('node:assert/strict');

const queries = [];
const dbPath = require.resolve('../src/config/database');
require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
        async execute(sql, params = []) {
            queries.push({ sql, params });
            return [[]];
        },
    },
};

const Chat = require('../src/models/chatModel');
const Listing = require('../src/models/listingModel');
const Monetization = require('../src/models/monetizationModel');
const Bill = require('../src/models/billModel');
const BillPaymentIntent = require('../src/models/billPaymentIntentModel');
const WalletTopup = require('../src/models/walletTopupModel');
const MlDataset = require('../src/models/mlDatasetModel');

const cases = [
    ['chat messages', () => Chat.listMessages(5, 7, null, 50), 'LIMIT 50'],
    ['chat messages before a cursor', () => Chat.listMessages(5, 7, 90, 20), 'LIMIT 20'],
    ['landlord listings', () => Listing.getByLandlordPaginated(7, { page: 3, limit: 10 }), 'LIMIT 10 OFFSET 20'],
    ['payment history', () => Monetization.getPaymentHistoryPaginated(7, { page: 2, limit: 10 }), 'LIMIT 10 OFFSET 10'],
    ['payment history with a bad page', () => Monetization.getPaymentHistoryPaginated(7, { page: NaN, limit: NaN }), 'LIMIT 10 OFFSET 0'],
    ['room bills', () => Bill.getBillsByRoom(3, 12), 'LIMIT 12'],
    ['pending bill payments', () => BillPaymentIntent.getPending(50), 'LIMIT 50'],
    ['pending wallet top-ups', () => WalletTopup.getPending(50), 'LIMIT 50'],
    ['training candidates', () => MlDataset.getTrainingCandidates({ limit: 100 }), 'LIMIT 100'],
];

for (const [name, run, clause] of cases) {
    test(`${name}: LIMIT and OFFSET are written into the SQL`, async () => {
        queries.length = 0;
        await run();
        const paged = queries.find(query => /\bLIMIT\b/.test(query.sql) && /ORDER BY/.test(query.sql));
        assert.ok(paged, 'no paged query was run');
        assert.match(paged.sql, new RegExp(`${clause}\\b`));
        for (const { sql, params } of queries) {
            assert.equal((sql.match(/\?/g) || []).length, params.length);
        }
    });
}
