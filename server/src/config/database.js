
const mysql = require('mysql2');
const dotenv = require('dotenv');

dotenv.config();

// Hệ thống lưu mọi mốc giờ theo giờ Việt Nam (UTC+7). MySQL và Node trên Railway chạy giờ UTC,
// nên nếu không ép múi giờ thì NOW(), created_at và các ngày giờ ghi từ Node lệch 7 tiếng so với
// máy local. Giá trị lấy từ biến môi trường để đổi được mà không sửa code.
const DB_TIME_ZONE = process.env.DB_TIME_ZONE || '+07:00';

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,

  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true,
  // Cách mysql2 đổi đối tượng Date của Node thành chuỗi khi ghi vào MySQL.
  timezone: DB_TIME_ZONE
});

// Múi giờ của phiên MySQL: quyết định NOW(), CURDATE(), CURRENT_TIMESTAMP và cách đọc cột TIMESTAMP.
pool.on('connection', (connection) => {
  connection.query('SET time_zone = ?', [DB_TIME_ZONE]);
});

const promisePool = pool.promise();

// Kiểm tra kết nối MySQL
promisePool.query('SELECT 1 AS connected, DATABASE() AS database_name')
  .then(([rows]) => {
    console.log('[MYSQL] Connected successfully!');
    console.log('[MYSQL] Database:', rows[0].database_name);
  })
  .catch(error => {
    console.error('[MYSQL] Connection failed:', error.code || error.message);
  });

module.exports = promisePool;
