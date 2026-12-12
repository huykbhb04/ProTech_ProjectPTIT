const db = require('../src/config/database');

const COLUMNS = [
  ['payment_day', 'TINYINT UNSIGNED NOT NULL DEFAULT 5'],
  ['management_fee', 'DECIMAL(12,2) NOT NULL DEFAULT 0'],
  ['internet_fee', 'DECIMAL(12,2) NOT NULL DEFAULT 0'],
];

async function columnExists(table, column) {
  const [rows] = await db.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].count > 0;
}

async function main() {
  for (const [name, definition] of COLUMNS) {
    if (await columnExists('contracts', name)) {
      console.log(`contracts.${name} already exists`);
      continue;
    }
    await db.query(`ALTER TABLE contracts ADD COLUMN ${name} ${definition}`);
    console.log(`Added contracts.${name}`);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
