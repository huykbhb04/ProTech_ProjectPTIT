
const mysql = require('mysql2');
const dotenv = require('dotenv');

dotenv.config();

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,

  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true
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
