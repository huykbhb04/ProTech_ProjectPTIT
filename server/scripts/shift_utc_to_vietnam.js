#!/usr/bin/env node
/*
 * Cộng 7 giờ cho dữ liệu ngày giờ cũ trên Railway (đang lưu theo UTC) để khớp với giờ Việt Nam.
 *
 * Từ commit "run the database session in Vietnam time" trở đi, ứng dụng ghi giờ Việt Nam.
 * Các dòng ghi TRƯỚC thời điểm đó vẫn là UTC nên hiện sớm hơn 7 giờ. Script này chỉ sửa
 * những dòng cũ đó, mỗi bảng đúng một lần (có bảng đánh dấu tz_shift_log), và không đụng đến:
 *   - cột TIMESTAMP (MySQL tự đổi theo múi giờ của phiên),
 *   - cột DATE/TIME do người dùng nhập (ngày bắt đầu hợp đồng, giờ hẹn xem phòng...).
 *
 * Cách dùng (chạy trên máy của bạn, kết nối tới database Railway qua địa chỉ công khai):
 *   1. Xem trước, không ghi gì:
 *        MIGRATE_DB_URL="mysql://user:pass@host:port/railway" node scripts/shift_utc_to_vietnam.js --cutoff "2026-12-16 00:00:00"
 *   2. Chạy thật (sau khi đã tạo bản sao lưu ở tab Backups của Railway):
 *        MIGRATE_DB_URL="..." node scripts/shift_utc_to_vietnam.js --cutoff "2026-12-16 00:00:00" --apply --backup-done
 *
 * --cutoff là thời điểm bản sửa múi giờ được deploy, tính theo UTC. Lấy giờ deploy ở tab Deployments
 * của Railway (giờ Việt Nam) rồi TRỪ 7 GIỜ. Ví dụ deploy lúc 04:30 ngày 16/12 giờ Việt Nam
 * thì cutoff là "2026-12-15 21:30:00". Mọi dòng có mốc giờ <= cutoff được coi là UTC (cũ).
 *   - Cutoff sớm hơn lúc deploy: script thấy dòng nằm lọt trong 7 giờ sau cutoff và từ chối chạy.
 *   - Cutoff muộn hơn lúc deploy quá 7 giờ: script KHÔNG phát hiện được và sẽ cộng nhầm cả
 *     những dòng mới, vì vậy đừng chọn muộn hơn giờ deploy nhiều.
 *   - Cutoff không được ở tương lai so với giờ UTC hiện tại.
 */
const mysql = require('mysql2/promise');

const SHIFT_HOURS = 7;

// mode 'row': cả dòng được tạo cùng lúc, dùng cột `by` để biết dòng cũ hay mới (kể cả các cột
//   ngày giờ trong tương lai như hạn tin đăng).
// mode 'value': từng cột là một thời điểm đã xảy ra, tự so với cutoff.
const PLAN = [
    { table: 'users', mode: 'row', by: 'created_at', cols: ['created_at'] },
    { table: 'bills', mode: 'row', by: 'created_at', cols: ['created_at', 'confirmed_at', 'paid_at'] },
    { table: 'bill_notifications', mode: 'value', cols: ['sent_at'] },
    { table: 'bill_payment_intents', mode: 'row', by: 'created_at', cols: ['created_at', 'matched_at', 'credited_at', 'expires_at'] },
    { table: 'bookings', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at', 'payment_date', 'payout_date'] },
    { table: 'buildings', mode: 'value', cols: ['archived_at'] },
    { table: 'contracts', mode: 'value', cols: ['tenant_signed_at', 'landlord_signed_at', 'handover_date'] },
    { table: 'contract_members', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at'] },
    { table: 'contract_vehicles', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at'] },
    { table: 'conversations', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at', 'last_message_at'] },
    { table: 'conversation_members', mode: 'value', cols: ['joined_at'] },
    { table: 'messages', mode: 'row', by: 'created_at', cols: ['created_at'] },
    { table: 'notifications', mode: 'row', by: 'created_at', cols: ['created_at'] },
    { table: 'landlord_complaints', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at', 'resolved_at'] },
    { table: 'reputation_logs', mode: 'row', by: 'created_at', cols: ['created_at'] },
    { table: 'listing_disputes', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at'] },
    { table: 'listing_reports', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at'] },
    { table: 'listing_payments', mode: 'row', by: 'created_at', cols: ['created_at'] },
    { table: 'listing_price_history', mode: 'value', cols: ['changed_at'] },
    { table: 'ml_dataset_records', mode: 'row', by: 'dataset_added_at', cols: ['dataset_added_at', 'label_observed_at'] },
    { table: 'platform_payment_methods', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at'] },
    { table: 'roommate_profiles', mode: 'value', cols: ['updated_at'] },
    { table: 'room_listings', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at', 'expires_at', 'premium_until', 'price_updated_at', 'label_observed_at', 'dataset_added_at'] },
    { table: 'saved_listings', mode: 'row', by: 'created_at', cols: ['created_at'] },
    { table: 'saved_roommate_profiles', mode: 'row', by: 'created_at', cols: ['created_at'] },
    { table: 'wallet_topups', mode: 'row', by: 'created_at', cols: ['created_at', 'updated_at', 'matched_at', 'credited_at'] },
];

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
};

const fail = (message) => {
    console.error(`\n✖ ${message}`);
    process.exit(1);
};

const q = (name) => `\`${name}\``;

async function main() {
    const url = process.env.MIGRATE_DB_URL;
    const cutoff = option('--cutoff');
    const apply = flag('--apply');

    if (!url) fail('Thiếu biến môi trường MIGRATE_DB_URL (địa chỉ kết nối MySQL của Railway).');
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(cutoff || '')) fail('Thiếu hoặc sai --cutoff. Ví dụ: --cutoff "2026-12-16 00:00:00" (giờ UTC).');
    if (apply && !flag('--backup-done')) fail('Hãy tạo bản sao lưu ở tab Backups của Railway rồi thêm --backup-done để chạy thật.');

    const connection = await mysql.createConnection({ uri: url, dateStrings: true });

    try {
        // Nếu máy chủ không chạy UTC thì dữ liệu cũ chưa chắc là UTC: dừng lại thay vì sửa nhầm.
        const [[clock]] = await connection.query('SELECT NOW() AS local_now, UTC_TIMESTAMP() AS utc_now, @@session.time_zone AS tz');
        console.log(`Máy chủ MySQL: NOW()=${clock.local_now}  UTC_TIMESTAMP()=${clock.utc_now}  time_zone=${clock.tz}`);
        if (clock.local_now !== clock.utc_now && !flag('--force')) {
            fail('MySQL không chạy giờ UTC, dữ liệu cũ có thể đã đúng giờ. Không làm gì cả (thêm --force nếu bạn chắc chắn).');
        }
        await connection.query("SET time_zone = '+00:00'");

        const [[{ now_utc }]] = await connection.query('SELECT UTC_TIMESTAMP() AS now_utc');
        if (cutoff > now_utc) fail(`--cutoff (${cutoff}) nằm trong tương lai so với giờ UTC hiện tại (${now_utc}).`);

        const [tables] = await connection.query('SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()');
        const existingTables = new Set(tables.map((row) => row.name.toLowerCase()));
        const [columns] = await connection.query("SELECT table_name AS t, column_name AS c, data_type AS d FROM information_schema.columns WHERE table_schema = DATABASE()");
        const columnType = new Map(columns.map((row) => [`${row.t.toLowerCase()}.${row.c.toLowerCase()}`, row.d.toLowerCase()]));

        // Bảng nào đã cộng giờ ở lần chạy trước thì bỏ qua ngay từ bước kiểm tra, vì các dòng đã cộng
        // giờ nằm sau cutoff và sẽ làm phép kiểm tra "cutoff sai" báo nhầm.
        const alreadyDone = new Set();
        if (existingTables.has('tz_shift_log')) {
            const [logged] = await connection.query('SELECT table_name AS name FROM tz_shift_log');
            logged.forEach((row) => alreadyDone.add(row.name.toLowerCase()));
        }

        console.log(`\nCutoff (UTC): ${cutoff}   |   ${apply ? 'CHẠY THẬT' : 'XEM TRƯỚC (không ghi gì)'}\n`);

        const jobs = [];
        for (const item of PLAN) {
            if (!existingTables.has(item.table)) {
                console.log(`- ${item.table}: bảng chưa có, bỏ qua`);
                continue;
            }
            if (alreadyDone.has(item.table)) {
                console.log(`= ${item.table}: đã cộng giờ ở lần chạy trước, bỏ qua`);
                continue;
            }
            // Chỉ động vào cột DATETIME; TIMESTAMP/DATE/TIME được bỏ qua để không sửa nhầm.
            const cols = item.cols.filter((col) => columnType.get(`${item.table}.${col}`) === 'datetime');
            const skipped = item.cols.filter((col) => !cols.includes(col));
            if (skipped.length) console.log(`  (${item.table}: bỏ qua cột không phải DATETIME hoặc không tồn tại: ${skipped.join(', ')})`);
            if (!cols.length || (item.mode === 'row' && !cols.includes(item.by))) {
                console.log(`- ${item.table}: không có cột phù hợp, bỏ qua`);
                continue;
            }

            let target;
            let ambiguous;
            if (item.mode === 'row') {
                [[{ n: target }]] = await connection.query(`SELECT COUNT(*) AS n FROM ${q(item.table)} WHERE ${q(item.by)} <= ?`, [cutoff]);
                [[{ n: ambiguous }]] = await connection.query(
                    `SELECT COUNT(*) AS n FROM ${q(item.table)} WHERE ${q(item.by)} > ? AND ${q(item.by)} < DATE_ADD(?, INTERVAL ${SHIFT_HOURS} HOUR)`,
                    [cutoff, cutoff]
                );
            } else {
                const any = cols.map((col) => `${q(col)} <= ?`).join(' OR ');
                [[{ n: target }]] = await connection.query(`SELECT COUNT(*) AS n FROM ${q(item.table)} WHERE ${any}`, cols.map(() => cutoff));
                const gap = cols.map((col) => `(${q(col)} > ? AND ${q(col)} < DATE_ADD(?, INTERVAL ${SHIFT_HOURS} HOUR))`).join(' OR ');
                [[{ n: ambiguous }]] = await connection.query(`SELECT COUNT(*) AS n FROM ${q(item.table)} WHERE ${gap}`, cols.flatMap(() => [cutoff, cutoff]));
            }
            console.log(`- ${item.table}: ${target} dòng sẽ được cộng ${SHIFT_HOURS} giờ (${cols.join(', ')})${ambiguous ? `  ⚠ ${ambiguous} dòng nằm trong ${SHIFT_HOURS} giờ sau cutoff` : ''}`);
            jobs.push({ ...item, cols, target, ambiguous });
        }

        const ambiguousTables = jobs.filter((job) => job.ambiguous > 0).map((job) => job.table);
        if (ambiguousTables.length) {
            fail(`Có dòng nằm trong ${SHIFT_HOURS} giờ ngay sau cutoff ở: ${ambiguousTables.join(', ')}. Cutoff đang sớm hơn lúc deploy. Chọn cutoff bằng giờ deploy (đã trừ 7 giờ, tính theo UTC), tối đa muộn hơn vài giờ, rồi chạy lại.`);
        }

        if (!apply) {
            console.log('\nĐây mới là bản xem trước. Kiểm tra số dòng ở trên rồi chạy lại với --apply --backup-done.');
            return;
        }

        await connection.query(`CREATE TABLE IF NOT EXISTS tz_shift_log (
            table_name VARCHAR(64) PRIMARY KEY,
            rows_shifted INT NOT NULL,
            cutoff_utc DATETIME NOT NULL,
            shifted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);

        for (const job of jobs) {
            await connection.beginTransaction();
            try {
                // Khóa dòng đánh dấu để hai lần chạy cùng lúc không cộng trùng.
                const [done] = await connection.query('SELECT 1 FROM tz_shift_log WHERE table_name = ? FOR UPDATE', [job.table]);
                if (done.length) {
                    await connection.rollback();
                    console.log(`= ${job.table}: đã cộng giờ trước đó, bỏ qua`);
                    continue;
                }

                let sql;
                let params;
                if (job.mode === 'row') {
                    const sets = job.cols.map((col) => `${q(col)} = DATE_ADD(${q(col)}, INTERVAL ${SHIFT_HOURS} HOUR)`);
                    sql = `UPDATE ${q(job.table)} SET ${sets.join(', ')} WHERE ${q(job.by)} <= ?`;
                    params = [cutoff];
                } else {
                    const sets = job.cols.map((col) => `${q(col)} = IF(${q(col)} <= ?, DATE_ADD(${q(col)}, INTERVAL ${SHIFT_HOURS} HOUR), ${q(col)})`);
                    const any = job.cols.map((col) => `${q(col)} <= ?`).join(' OR ');
                    sql = `UPDATE ${q(job.table)} SET ${sets.join(', ')} WHERE ${any}`;
                    params = [...job.cols.map(() => cutoff), ...job.cols.map(() => cutoff)];
                }
                const [result] = await connection.query(sql, params);
                await connection.query('INSERT INTO tz_shift_log (table_name, rows_shifted, cutoff_utc) VALUES (?, ?, ?)', [job.table, result.affectedRows, cutoff]);
                await connection.commit();
                console.log(`✔ ${job.table}: đã cộng ${SHIFT_HOURS} giờ cho ${result.affectedRows} dòng`);
            } catch (error) {
                await connection.rollback();
                throw new Error(`Lỗi ở bảng ${job.table}: ${error.message}. Bảng này đã được hoàn tác; các bảng trước đó giữ nguyên và sẽ được bỏ qua khi chạy lại.`);
            }
        }
        console.log('\nXong. Chạy lại script này cũng an toàn: bảng nào đã cộng giờ sẽ được bỏ qua.');
    } finally {
        await connection.end();
    }
}

main().catch((error) => fail(error.message));
