// Dates of a new draft contract. Tenants are in Vietnam while the server may run
// in UTC, so "today" is always read in Vietnam time.
const draftDates = (now = new Date()) => {
    const start_date = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }); // yyyy-mm-dd
    const [year, month, day] = start_date.split('-').map(Number);
    const end_date = new Date(Date.UTC(year + 1, month - 1, day)).toISOString().slice(0, 10);
    return { start_date, end_date };
};

module.exports = { draftDates };
