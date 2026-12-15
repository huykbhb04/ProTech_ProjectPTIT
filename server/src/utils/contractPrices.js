// Utility prices have one source: the room. The listing shows the room's price, and a
// contract keeps a copy in service_commitments, which billing already reads first.
const LABELS = { electricity: 'Điện', water: 'Nước', service: 'Phí dịch vụ' };
const KEYS = Object.keys(LABELS);

const parse = value => {
    if (typeof value !== 'string') return value || {};
    try { return JSON.parse(value) || {}; } catch { return {}; }
};

const roomPrices = room => Object.fromEntries(KEYS
    .map(key => [key, { price: Number(room?.[`${key}_price`]) }])
    .filter(([, entry]) => entry.price > 0));

const listingPrices = room => {
    if (!room) return {};
    const prices = {};
    for (const key of KEYS) {
        const price = Number(room[`${key}_price`]) || 0;
        // A meter price of 0 means "not set"; a service fee of 0 means free.
        if (price > 0 || key === 'service') prices[`${key}_price`] = price;
    }
    return prices;
};

const priceOf = (commitments, key) => {
    const price = Number(parse(commitments)[key]?.price);
    return price > 0 ? price : null;
};

const keepPrices = (current, next) => {
    const saved = parse(current);
    return { ...parse(next), ...Object.fromEntries(KEYS.filter(key => saved[key]).map(key => [key, saved[key]])) };
};

const withContractPrices = (configs, commitments) => {
    const own = KEYS.filter(key => priceOf(commitments, key)).map(key => ({
        config_id: `contract-${key}`, type: key, name: LABELS[key], price: priceOf(commitments, key), from_index: 0, to_index: null,
    }));
    const replaced = new Set(own.map(row => row.type));
    return [...own, ...configs.filter(row => !replaced.has(row.type))];
};

// The service fee is charged per person per month, so a contract for 3 people pays it 3 times.
const headcount = occupants => Math.max(parseInt(occupants, 10) || 1, 1);

const applyContractPrices = contract => {
    if (!contract) return contract;
    const servicePrice = priceOf(contract.service_commitments, 'service');
    const occupants = headcount(contract.occupants);
    return {
        ...contract,
        electricity_price: priceOf(contract.service_commitments, 'electricity') ?? contract.electricity_price,
        water_price: priceOf(contract.service_commitments, 'water') ?? contract.water_price,
        // Per person per month; service_total is what the whole room pays per month.
        service_price: servicePrice,
        occupants,
        service_total: servicePrice === null ? null : servicePrice * occupants,
    };
};

module.exports = { roomPrices, listingPrices, priceOf, keepPrices, withContractPrices, applyContractPrices, headcount };
