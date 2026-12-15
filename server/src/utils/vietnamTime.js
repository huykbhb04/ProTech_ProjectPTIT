// Booking dates and times are saved as Vietnam wall-clock time (UTC+7, no daylight saving).
// The server often runs in UTC (Railway), so a plain `new Date('2026-12-15T23:10:00')` would
// be read as 23:10 UTC, seven hours later than the viewing really is.
const atVietnamTime = (date, time) => {
    const day = String(date || '').slice(0, 10);
    const clock = String(time || '').slice(0, 5);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(clock)) return new Date(NaN);
    return new Date(`${day}T${clock}:00+07:00`);
};

// Today's calendar date in Vietnam as yyyy-mm-dd, however the server clock is set.
const vietnamToday = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

// yyyyMMddHHmmss in Vietnam time, the format VNPay expects for vnp_CreateDate / vnp_ExpireDate.
const vietnamStamp = (date = new Date()) => {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23',
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
        }).formatToParts(date).map((part) => [part.type, part.value])
    );
    return `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}${parts.second}`;
};

module.exports = { atVietnamTime, vietnamToday, vietnamStamp };
