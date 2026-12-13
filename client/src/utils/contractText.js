// A draft stores its terms with {{placeholders}}. Fill them the way the server does
// (renderContractText), using what the tenant is about to sign.
const viDate = value => {
    const [year, month, day] = String(value || '').slice(0, 10).split('-');
    return day ? `${day}/${month}/${year}` : '';
};

const money = value => new Intl.NumberFormat('vi-VN').format(Number(value) || 0);

const listTerms = content => {
    try {
        const parsed = typeof content === 'string' ? JSON.parse(content) : content;
        if (Array.isArray(parsed?.sections)) return parsed.sections.map(section => `${section.heading}\n${section.body}`);
        return Array.isArray(parsed?.terms) ? parsed.terms : [];
    } catch { return []; }
};

export const contractTerms = (contract, { info, startDate, endDate, today }) => {
    if (!contract) return [];
    const values = {
        contract_date: viDate(contract.tenant_signed_at || today),
        building_name: contract.building_name,
        building_address: contract.building_address,
        room_number: contract.room_number,
        landlord_name: contract.landlord_name,
        landlord_phone: contract.landlord_phone,
        landlord_address: contract.building_address,
        tenant_name: info.full_name,
        tenant_id_number: info.id_number,
        tenant_dob: viDate(info.dob),
        tenant_address: info.address,
        start_date: viDate(startDate),
        end_date: viDate(endDate),
        monthly_price: money(contract.monthly_price),
        deposit_amount: money(contract.deposit_amount),
        payment_day: contract.payment_day,
    };
    return listTerms(contract.contract_content).map(term =>
        String(term).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => String(values[key] || '……')));
};

export const vnd = value => `${money(value)}đ`;

// dd/mm/yyyy, or an empty string when there is no date.
export const longDate = value => value
    ? new Date(value).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '';
