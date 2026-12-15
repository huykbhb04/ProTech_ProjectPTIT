#!/usr/bin/env node
/*
 * Sửa cấu trúc database: dựng lại bảng `conversations` bị hỏng, dọn dữ liệu mồ côi và thêm các khóa ngoại còn thiếu.
 *
 * Mặc định CHỈ XEM TRƯỚC (không ghi gì). Chạy được nhiều lần: bước nào đã xong thì tự bỏ qua.
 *
 *   Local (đọc DB_HOST, DB_USER... trong server/.env):
 *     node scripts/repair_schema.js                       xem trước
 *     node scripts/repair_schema.js --apply --backup-done chạy thật
 *   Railway: đặt MIGRATE_DB_URL (MYSQL_PUBLIC_URL của Railway) trước khi chạy, các lệnh giống hệt.
 *
 * Quy tắc xóa (ON DELETE) được chọn theo ý nghĩa dữ liệu:
 *   CASCADE   dữ liệu cá nhân hoặc phụ thuộc hoàn toàn (thông báo, tin đã lưu, hồ sơ ở ghép...).
 *   SET NULL  hồ sơ lịch sử cần giữ lại khi bản ghi cha mất (hợp đồng và hóa đơn của người thuê đã xóa).
 *   RESTRICT  chặn xóa khi còn dữ liệu quan trọng (chủ nhà còn tòa nhà, phòng còn hợp đồng, người có giao dịch tiền).
 */
const path = require('path');
const mysql = require('mysql2/promise');

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

// [bảng con, cột, bảng cha, cột cha, ON DELETE]. Thứ tự là thứ tự xử lý: dữ liệu cha xóa trước, bảng con dọn sau.
const RULES = [
    ['rooms', 'building_id', 'buildings', 'building_id', 'RESTRICT'],
    ['room_listings', 'room_id', 'rooms', 'room_id', 'CASCADE'],
    ['room_listings', 'category_id', 'categories', 'category_id', 'SET NULL'],
    ['room_listings', 'package_id', 'listing_packages', 'package_id', 'SET NULL'],
    ['room_listings', 'premium_service_id', 'premium_services', 'service_id', 'SET NULL'],
    ['categories', 'parent_id', 'categories', 'category_id', 'SET NULL'],
    ['buildings', 'landlord_id', 'users', 'user_id', 'RESTRICT'],
    ['bookings', 'room_id', 'rooms', 'room_id', 'CASCADE'],
    ['bookings', 'tenant_id', 'users', 'user_id', 'CASCADE'],
    ['contracts', 'room_id', 'rooms', 'room_id', 'RESTRICT'],
    ['contracts', 'tenant_id', 'users', 'user_id', 'SET NULL'],
    ['contracts', 'landlord_id', 'users', 'user_id', 'SET NULL'],
    ['contracts', 'booking_id', 'bookings', 'booking_id', 'SET NULL'],
    ['check_in_out_logs', 'contract_id', 'contracts', 'contract_id', 'CASCADE'],
    ['notifications', 'user_id', 'users', 'user_id', 'CASCADE'],
    ['saved_listings', 'user_id', 'users', 'user_id', 'CASCADE'],
    ['saved_listings', 'listing_id', 'room_listings', 'listing_id', 'CASCADE'],
    ['roommate_profiles', 'user_id', 'users', 'user_id', 'CASCADE'],
    ['maintenance_requests', 'room_id', 'rooms', 'room_id', 'CASCADE'],
    ['maintenance_requests', 'tenant_id', 'users', 'user_id', 'CASCADE'],
    ['room_assets', 'room_id', 'rooms', 'room_id', 'CASCADE'],
    ['service_readings', 'room_id', 'rooms', 'room_id', 'CASCADE'],
    ['utility_configs', 'landlord_id', 'users', 'user_id', 'CASCADE'],
    ['banner_requests', 'landlord_id', 'users', 'user_id', 'RESTRICT'],
    ['banner_requests', 'listing_id', 'room_listings', 'listing_id', 'SET NULL'],
    ['listing_payments', 'user_id', 'users', 'user_id', 'RESTRICT'],
    ['listing_payments', 'listing_id', 'room_listings', 'listing_id', 'SET NULL'],
    ['listing_price_history', 'changed_by_user_id', 'users', 'user_id', 'SET NULL'],
    ['reputation_logs', 'admin_id', 'users', 'user_id', 'SET NULL'],
    ['conversations', 'match_user_a_id', 'users', 'user_id', 'SET NULL'],
    ['conversations', 'match_user_b_id', 'users', 'user_id', 'SET NULL'],
    ['conversations', 'ai_user_id', 'users', 'user_id', 'CASCADE'],
    ['conversations', 'room_id', 'rooms', 'room_id', 'SET NULL'],
    ['conversation_members', 'conversation_id', 'conversations', 'conversation_id', 'CASCADE'],
    ['conversation_members', 'last_read_message_id', 'messages', 'message_id', 'SET NULL'],
    ['messages', 'conversation_id', 'conversations', 'conversation_id', 'CASCADE'],
    ['messages', 'reply_to_message_id', 'messages', 'message_id', 'SET NULL'],
];

const CONVERSATIONS_DDL = `CREATE TABLE conversations (
    conversation_id INT AUTO_INCREMENT PRIMARY KEY,
    kind ENUM('direct', 'ai') NOT NULL,
    match_user_a_id INT NULL,
    match_user_b_id INT NULL,
    ai_user_id INT NULL,
    room_id INT NULL,
    last_message_preview VARCHAR(255) NULL,
    last_message_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_conversations_direct_pair (kind, match_user_a_id, match_user_b_id),
    UNIQUE KEY uq_conversations_ai_user (kind, ai_user_id),
    INDEX idx_conversations_kind_last (kind, last_message_at),
    INDEX idx_conversations_room (room_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`;

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const q = (name) => `\`${name}\``;
const fail = (message) => { console.error(`\n✖ ${message}`); process.exit(1); };
const title = (text) => console.log(`\n== ${text}`);

const connect = () => {
    if (process.env.MIGRATE_DB_URL) return mysql.createConnection({ uri: process.env.MIGRATE_DB_URL, dateStrings: true });
    const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
    if (!DB_HOST || !DB_USER || !DB_NAME) fail('Thiếu cấu hình database: đặt MIGRATE_DB_URL hoặc DB_HOST/DB_USER/DB_NAME trong server/.env.');
    return mysql.createConnection({ host: DB_HOST, port: Number(DB_PORT || 3306), user: DB_USER, password: DB_PASSWORD, database: DB_NAME, dateStrings: true });
};

async function tableState(conn, name) {
    const [[row]] = await conn.query('SELECT engine FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', [name]);
    if (!row) return 'missing';
    try {
        await conn.query(`SELECT 1 FROM ${q(name)} LIMIT 1`);
        return 'ok';
    } catch {
        return 'broken';
    }
}

// Cuộc trò chuyện được dựng lại từ conversation_members và messages (hai bảng này còn nguyên).
async function planConversations(conn) {
    const hasMembers = (await tableState(conn, 'conversation_members')) === 'ok';
    const hasMessages = (await tableState(conn, 'messages')) === 'ok';
    if (!hasMembers && !hasMessages) return [];
    const [members] = hasMembers ? await conn.query('SELECT conversation_id, user_id, joined_at FROM conversation_members ORDER BY conversation_id, user_id') : [[]];
    const [messages] = hasMessages
        ? await conn.query('SELECT conversation_id, kind, body, created_at FROM messages ORDER BY message_id')
        : [[]];

    const byId = new Map();
    const touch = (id) => {
        if (!byId.has(id)) byId.set(id, { id, users: [], msgs: 0, hasAi: false, first: null, last: null, preview: null });
        return byId.get(id);
    };
    members.forEach((m) => {
        const c = touch(m.conversation_id);
        c.users.push(m.user_id);
        if (!c.first || m.joined_at < c.first) c.first = m.joined_at;
    });
    messages.forEach((m) => {
        const c = touch(m.conversation_id);
        c.msgs += 1;
        if (m.kind === 'ai') c.hasAi = true;
        if (!c.first || m.created_at < c.first) c.first = m.created_at;
        if (!c.last || m.created_at >= c.last) {
            c.last = m.created_at;
            const body = String(m.body || '');
            c.preview = (m.kind === 'image' ? '📷 Hình ảnh' : m.kind === 'file' ? `📎 ${body}` : body).slice(0, 255);
        }
    });

    const aiTaken = new Set();
    const keep = [];
    const drop = [];
    [...byId.values()].sort((a, b) => a.id - b.id).forEach((c) => {
        if (!c.msgs && c.users.length < 2) { drop.push(c); return; }   // phòng chat trống, một người: không có gì để giữ
        let kind = 'direct';
        let a = null;
        let b = null;
        let ai = null;
        if (c.users.length === 1 && c.hasAi && !aiTaken.has(c.users[0])) {
            kind = 'ai';
            ai = c.users[0];
            aiTaken.add(ai);
        } else {
            const sorted = [...c.users].sort((x, y) => x - y);
            a = sorted[0] ?? null;
            b = sorted[1] ?? null;   // người còn lại đã bị xóa: để NULL đúng như ON DELETE SET NULL
        }
        keep.push({ ...c, kind, a, b, ai });
    });
    return { keep, drop };
}

async function stepConversations(conn) {
    title('1. Bảng conversations');
    const state = await tableState(conn, 'conversations');
    if (state === 'ok') { console.log('  Bảng đọc được, không cần dựng lại.'); return; }
    console.log(`  Trạng thái: ${state === 'missing' ? 'chưa có bảng' : 'HỎNG (engine không đọc được)'}`);
    const plan = await planConversations(conn);
    const { keep = [], drop = [] } = plan;
    keep.forEach((c) => console.log(`  + dựng lại #${c.id}: ${c.kind === 'ai' ? `AI của user ${c.ai}` : `chat giữa ${c.a} và ${c.b ?? '(người đã xóa)'}`}, ${c.msgs} tin nhắn`));
    drop.forEach((c) => console.log(`  - bỏ #${c.id}: phòng chat trống chỉ có user ${c.users.join(',')}`));
    if (!apply) { console.log('  (xem trước: chưa thay đổi gì)'); return; }

    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    try {
        if (state === 'broken') {
            try {
                await conn.query('DROP TABLE IF EXISTS conversations');
            } catch (error) {
                fail(`Không xóa được bảng hỏng conversations: ${error.message}\n  Hãy tắt MySQL (XAMPP), xóa file conversations.frm / conversations.ibd trong thư mục data/<tên database>, bật lại MySQL rồi chạy lại script.`);
            }
        }
        await conn.query(CONVERSATIONS_DDL);
        for (const c of keep) {
            await conn.query(
                'INSERT INTO conversations (conversation_id, kind, match_user_a_id, match_user_b_id, ai_user_id, last_message_preview, last_message_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [c.id, c.kind, c.a, c.b, c.ai, c.preview, c.last, c.first || c.last || new Date().toISOString().slice(0, 19).replace('T', ' ')]
            );
        }
        if (drop.length && (await tableState(conn, 'conversation_members')) === 'ok') {
            await conn.query('DELETE FROM conversation_members WHERE conversation_id IN (?)', [drop.map((c) => c.id)]);
        }
    } finally {
        await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    }
    console.log(`  ✔ đã dựng lại ${keep.length} cuộc trò chuyện (room_id cũ không khôi phục được nên để trống)`);
}

const joinSql = (rule) => {
    const [child, col, parent, pcol] = rule;
    return `FROM ${q(child)} c LEFT JOIN ${q(parent)} p ON p.${q(pcol)} = c.${q(col)} WHERE c.${q(col)} IS NOT NULL AND p.${q(pcol)} IS NULL`;
};

const normalizeType = (type) => String(type).toLowerCase().replace(/\(\d+\)/, '').trim();

async function fkExists(conn, [child, col, parent]) {
    const [rows] = await conn.query(
        'SELECT 1 FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? AND referenced_table_name = ? LIMIT 1',
        [child, col, parent]
    );
    return rows.length > 0;
}

async function columnType(conn, table, col) {
    const [[row]] = await conn.query('SELECT column_type t, is_nullable n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?', [table, col]);
    return row;
}

async function stepRules(conn) {
    title('2. Dọn dữ liệu mồ côi và thêm khóa ngoại');
    const summary = { cleaned: 0, added: 0, skipped: 0, blocked: [] };
    for (const rule of RULES) {
        const [child, col, parent, pcol, onDelete] = rule;
        const label = `${child}.${col} -> ${parent}.${pcol} (${onDelete})`;
        const states = [await tableState(conn, child), await tableState(conn, parent)];
        if (states.includes('missing') || states.includes('broken')) { console.log(`  · ${label}: bảng chưa sẵn sàng, bỏ qua`); summary.skipped += 1; continue; }
        const childCol = await columnType(conn, child, col);
        const parentCol = await columnType(conn, parent, pcol);
        if (!childCol || !parentCol) { console.log(`  · ${label}: không có cột, bỏ qua`); summary.skipped += 1; continue; }
        if (normalizeType(childCol.t) !== normalizeType(parentCol.t)) { console.log(`  ! ${label}: kiểu cột khác nhau (${childCol.t} / ${parentCol.t}), không thêm được`); summary.blocked.push(label); continue; }
        if (onDelete === 'SET NULL' && childCol.n === 'NO') { console.log(`  ! ${label}: cột không cho NULL nên không dùng SET NULL được`); summary.blocked.push(label); continue; }

        const [[{ n: orphans }]] = await conn.query(`SELECT COUNT(*) AS n ${joinSql(rule)}`);
        const exists = await fkExists(conn, rule);
        if (orphans) {
            const action = onDelete === 'CASCADE' ? 'xóa' : onDelete === 'SET NULL' ? 'gỡ liên kết (đặt NULL)' : null;
            if (!action) {
                console.log(`  ! ${label}: ${orphans} dòng mồ côi nhưng quy tắc RESTRICT không tự xóa, cần xử lý tay`);
                summary.blocked.push(label);
                continue;
            }
            const [sample] = await conn.query(`SELECT DISTINCT c.${q(col)} AS v ${joinSql(rule)} LIMIT 10`);
            console.log(`  ~ ${label}: ${orphans} dòng mồ côi (giá trị ${sample.map((r) => r.v).join(', ')}) -> ${action}`);
            if (apply) {
                const sql = onDelete === 'CASCADE'
                    ? `DELETE c ${joinSql(rule)}`
                    : `UPDATE ${q(child)} c LEFT JOIN ${q(parent)} p ON p.${q(pcol)} = c.${q(col)} SET c.${q(col)} = NULL WHERE c.${q(col)} IS NOT NULL AND p.${q(pcol)} IS NULL`;
                await conn.query(sql);
            }
            summary.cleaned += orphans;
        }
        if (exists) { console.log(`  = ${label}: đã có khóa ngoại`); continue; }
        if (!apply) { console.log(`  + ${label}: sẽ thêm khóa ngoại`); summary.added += 1; continue; }
        try {
            await conn.query(`ALTER TABLE ${q(child)} ADD CONSTRAINT ${q(`fk_${child}_${col}`)} FOREIGN KEY (${q(col)}) REFERENCES ${q(parent)} (${q(pcol)}) ON DELETE ${onDelete}`);
            console.log(`  ✔ ${label}: đã thêm khóa ngoại`);
            summary.added += 1;
        } catch (error) {
            console.log(`  ✖ ${label}: ${error.message}`);
            summary.blocked.push(label);
        }
    }
    return summary;
}

async function stepIndexes(conn) {
    title('3. Chỉ mục trùng');
    const [rows] = await conn.query("SELECT index_name FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'categories' AND column_name = 'slug'");
    const names = rows.map((r) => r.index_name);
    if (names.includes('idx_slug') && names.includes('slug')) {
        console.log('  categories.idx_slug trùng với unique `slug`' + (apply ? '' : ' -> sẽ xóa idx_slug'));
        if (apply) { await conn.query('ALTER TABLE categories DROP INDEX idx_slug'); console.log('  ✔ đã xóa idx_slug'); }
    } else {
        console.log('  Không có chỉ mục trùng.');
    }
}

async function stepReport(conn) {
    title('4. Việc cần xử lý tay (script không tự sửa)');
    let any = false;
    const [dup] = await conn.query("SELECT room_id, GROUP_CONCAT(contract_id) ids FROM contracts WHERE status = 'active' GROUP BY room_id HAVING COUNT(*) > 1");
    dup.forEach((r) => { any = true; console.log(`  • Phòng ${r.room_id} có nhiều hợp đồng đang hiệu lực: #${r.ids}. Hãy chấm dứt bản không còn dùng.`); });
    const [noTenant] = await conn.query("SELECT contract_id, room_id FROM contracts WHERE status = 'active' AND tenant_id IS NULL");
    noTenant.forEach((r) => { any = true; console.log(`  • Hợp đồng #${r.contract_id} (phòng ${r.room_id}) đang hiệu lực nhưng không còn người thuê.`); });
    const [[{ n: noLandlord }]] = await conn.query('SELECT COUNT(*) AS n FROM contracts WHERE landlord_id IS NULL');
    if (noLandlord) { any = true; console.log(`  • ${noLandlord} hợp đồng chưa có landlord_id (code đang lấy chủ nhà qua tòa nhà thay thế).`); }
    const [[{ n: blank }]] = await conn.query("SELECT COUNT(*) AS n FROM banner_requests WHERE status = '' OR status IS NULL");
    if (blank) { any = true; console.log(`  • ${blank} yêu cầu banner có trạng thái rỗng.`); }
    const [collations] = await conn.query("SELECT table_name AS t, table_collation AS c FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_collation <> 'utf8mb4_general_ci'");
    collations.forEach((r) => { any = true; console.log(`  • Bảng ${r.t} dùng collation ${r.c} (các bảng khác là utf8mb4_general_ci).`); });
    if (!any) console.log('  Không có.');
}

async function main() {
    const conn = await connect();
    try {
        const [[info]] = await conn.query('SELECT DATABASE() AS db, @@hostname AS host, VERSION() AS version');
        console.log(`Database: ${info.db} @ ${info.host} (${info.version})   |   ${apply ? 'CHẠY THẬT' : 'XEM TRƯỚC (không ghi gì)'}`);
        if (apply && !args.includes('--backup-done')) fail('Hãy sao lưu database trước (mysqldump hoặc tab Backups của Railway) rồi thêm --backup-done.');

        await stepConversations(conn);
        const summary = await stepRules(conn);
        await stepIndexes(conn);
        await stepReport(conn);

        title('Tổng kết');
        console.log(`  Dòng mồ côi ${apply ? 'đã xử lý' : 'sẽ xử lý'}: ${summary.cleaned}`);
        console.log(`  Khóa ngoại ${apply ? 'đã thêm' : 'sẽ thêm'}: ${summary.added}`);
        if (summary.blocked.length) console.log(`  Chưa làm được (${summary.blocked.length}):\n    - ${summary.blocked.join('\n    - ')}`);
        if (!apply) console.log('\nĐây mới là bản xem trước. Kiểm tra rồi chạy lại với --apply --backup-done.');
    } finally {
        await conn.end();
    }
}

main().catch((error) => fail(error.message));
