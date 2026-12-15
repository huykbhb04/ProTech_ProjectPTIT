// Booking dates and times are saved as Vietnam wall-clock time (UTC+7, no daylight saving).
// The server often runs in UTC (Railway), so a plain `new Date('2026-12-15T23:10:00')` would
// be read as 23:10 UTC, seven hours later than the viewing really is.
const atVietnamTime = (date, time) => {
    const day = String(date || '').slice(0, 10);
    const clock = String(time || '').slice(0, 5);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(clock)) return new Date(NaN);
    return new Date(`${day}T${clock}:00+07:00`);
};

module.exports = { atVietnamTime };
