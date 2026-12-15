const cron = require('node-cron');
const Bill = require('../models/billModel');
const Notification = require('../models/notificationModel');
const { init: initWalletTopupPoller } = require('./walletTopupPoller');

class CronJobs {
    static init() {
        console.log('🕐 Initializing Cron Jobs for Billing System...');

        // 1. Remind landlords to read the meters and issue invoices (25th @ 9:00 AM)
        cron.schedule('0 9 25 * *', async () => {
            console.log('🧾 Running: Send invoice reminders');
            await this.sendInvoiceReminders();
        }, {
            timezone: 'Asia/Ho_Chi_Minh'
        });

        // 2. Check and update overdue bills (Every day at 6:00 AM)
        cron.schedule('0 6 * * *', async () => {
            console.log('⏰ Running: Check overdue bills');
            await this.checkOverdueBills();
        }, {
            timezone: 'Asia/Ho_Chi_Minh'
        });

        // 3. Send payment reminders (7th of every month at 10:00 AM)
        cron.schedule('0 10 7 * *', async () => {
            console.log('💰 Running: Send payment reminders');
            await this.sendPaymentReminders();
        }, {
            timezone: 'Asia/Ho_Chi_Minh'
        });

        // 4. Hồi điểm uy tín cho chủ trọ không vi phạm thêm (mỗi ngày lúc 3:00)
        cron.schedule('0 3 * * *', async () => {
            try {
                const result = await require('./reputationService').runAutoRecovery();
                console.log(`🛡️ Reputation recovery: ${result.recovered}/${result.checked} landlords`);
            } catch (error) {
                console.error('[Reputation] Auto recovery failed:', error.message);
            }
        }, {
            timezone: 'Asia/Ho_Chi_Minh'
        });

        initWalletTopupPoller();

        console.log('✅ Cron Jobs initialized successfully');
        console.log('   - Invoice reminders: 25th @ 9:00 AM');
        console.log('   - Overdue check: Daily @ 6:00 AM');
        console.log('   - Payment reminders: 7th @ 10:00 AM');
        console.log('   - Reputation recovery: Daily @ 3:00 AM');
        console.log('   - Wallet topup polling: every interval');
    }

    static async sendInvoiceReminders() {
        try {
            const db = require('../config/database');

            const [landlords] = await db.execute(`
                SELECT bld.landlord_id, COUNT(*) AS rooms
                FROM contracts c
                JOIN rooms r ON c.room_id = r.room_id
                JOIN buildings bld ON r.building_id = bld.building_id
                WHERE c.status = 'active'
                GROUP BY bld.landlord_id
            `);

            for (const landlord of landlords) {
                await Notification.create(
                    landlord.landlord_id,
                    'Đến kỳ lập hóa đơn',
                    `Bạn có ${landlord.rooms} hợp đồng đang hoạt động. Hãy ghi số điện nước và gửi hóa đơn tháng này.`,
                    'bill'
                );
            }

            console.log(`✅ Sent invoice reminders to ${landlords.length} landlords`);
        } catch (error) {
            console.error('❌ Error sending invoice reminders:', error);
        }
    }

    static async checkOverdueBills() {
        try {
            const count = await Bill.checkOverdueBills();
            console.log(`✅ Updated ${count} overdue bills`);

            if (count > 0) {
                // Get overdue bills to send notifications
                const db = require('../config/database');
                const [overdueBills] = await db.execute(`
                    SELECT b.bill_id, b.billing_month, b.total_amount, b.due_date,
                           c.tenant_id, r.room_number
                    FROM bills b
                    JOIN contracts c ON b.contract_id = c.contract_id
                    JOIN rooms r ON b.room_id = r.room_id
                    WHERE b.status = 'overdue'
                      AND b.due_date = CURDATE() - INTERVAL 1 DAY
                `);

                for (const bill of overdueBills) {
                    const daysOverdue = Math.floor((new Date() - new Date(bill.due_date)) / (1000 * 60 * 60 * 24));

                    await Notification.create(
                        bill.tenant_id,
                        'Hóa đơn quá hạn!',
                        `⚠️ Hóa đơn phòng ${bill.room_number} tháng ${new Date(bill.billing_month).toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' })} đã quá hạn ${daysOverdue} ngày. Vui lòng thanh toán sớm.`,
                        'bill'
                    );
                }
            }
        } catch (error) {
            console.error('❌ Error checking overdue bills:', error);
        }
    }

    static async sendPaymentReminders() {
        try {
            const db = require('../config/database');

            // Get unpaid bills for current month
            const [bills] = await db.execute(`
                SELECT b.bill_id, b.billing_month, b.total_amount, b.due_date,
                       c.tenant_id, r.room_number
                FROM bills b
                JOIN contracts c ON b.contract_id = c.contract_id
                JOIN rooms r ON b.room_id = r.room_id
                WHERE b.status IN ('pending', 'confirmed')
                  AND MONTH(b.billing_month) = MONTH(CURDATE())
                  AND YEAR(b.billing_month) = YEAR(CURDATE())
            `);

            console.log(`Found ${bills.length} unpaid bills for payment reminders`);

            for (const bill of bills) {
                const daysUntilDue = Math.floor((new Date(bill.due_date) - new Date()) / (1000 * 60 * 60 * 24));

                if (daysUntilDue >= 0 && daysUntilDue <= 3) {
                    await Notification.create(
                        bill.tenant_id,
                        'Nhắc nhở thanh toán',
                        `⏰ Hóa đơn phòng ${bill.room_number} sẽ đến hạn vào ${new Date(bill.due_date).toLocaleDateString('vi-VN')} (còn ${daysUntilDue} ngày). Tổng tiền: ${Number(bill.total_amount).toLocaleString('vi-VN')} VNĐ`,
                        'bill'
                    );
                }
            }

            console.log(`✅ Sent ${bills.length} payment reminders`);
        } catch (error) {
            console.error('❌ Error sending payment reminders:', error);
        }
    }
}

module.exports = CronJobs;
