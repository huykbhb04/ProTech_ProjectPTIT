const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const dotenv = require('dotenv');
dotenv.config();
const db = require('./config/database');
const authRoutes = require('./routes/authRoutes');



const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({
    verify: (req, res, buffer) => {
        if (req.originalUrl.split('?')[0] === '/api/wallet-topups/topup/webhook') {
            req.rawBody = Buffer.from(buffer);
        }
    }
}));
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        console.log(`[RESPONSE] ${req.method} ${req.url} - ${res.statusCode} (${duration}ms)`);
    });
    console.log(`[REQUEST] ${req.method} ${req.url}`);
    if (req.headers.authorization) {
        console.log('  Authorization:', req.headers.authorization.substring(0, 30) + '...');
    } else {
        console.log('  Authorization: NONE');
    }
    next();
});

app.use(require('./middleware/sidebarSignalMiddleware').signalAdminsOnWrite);

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/properties', require('./routes/propertyRoutes'));
app.use('/api/upload', require('./routes/uploadRoutes'));
app.use('/api/tenant', require('./routes/tenantRoutes'));
app.use('/api/residents', require('./routes/residentRoutes'));
app.use('/api/listings', require('./routes/listingRoutes'));
app.use('/api/monetization', require('./routes/monetizationRoutes'));
app.use('/api/wallet-topups', require('./routes/walletTopupRoutes'));
app.use('/api/ai', require('./routes/aiRoutes')); // Register AI Routes
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/bookings', require('./routes/bookingRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/reputation', require('./routes/reputationRoutes'));
app.use('/api/sidebar-counts', require('./routes/sidebarCountRoutes'));
app.use('/api/contracts', require('./routes/contractRoutes'));
app.use('/api/bills', require('./routes/billRoutes'));
app.use('/api/bill-payments', require('./routes/billPaymentRoutes'));
app.use('/api/saved-listings', require('./routes/savedListingRoutes'));
app.use('/api/roommates', require('./routes/roommateRoutes'));
app.use('/api/chat', require('./routes/chatRoutes'));
app.use('/api/admin/system', require('./routes/adminConfigRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/landlord/banners', require('./routes/bannerRoutes'));
app.use('/api/landlord/stats', require('./routes/statisticsRoutes'));
app.use('/api/admin/stats', require('./routes/adminStatisticsRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/landlord/maintenance', require('./routes/maintenanceRoutes'));
app.use('/api/firebase', require('./routes/firebaseRoutes'));
app.use('/api/payments', require('./routes/sepayIpnRoutes'));

// Basic route
app.get('/', (req, res) => {
    res.json({ message: 'Welcome to Smart PropTech API' });
});

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
    cors: { origin: true, credentials: true },
});
require('./realtime/chatSocket')(io);

module.exports = app;
module.exports.httpServer = httpServer;
module.exports.io = io;

if (require.main === module) {
    const CronJobs = require('./services/cronJobs');
    CronJobs.init();
    httpServer.listen(PORT, '0.0.0.0', () => {
        console.log(`Server is running on port ${PORT}`);
    });
}
