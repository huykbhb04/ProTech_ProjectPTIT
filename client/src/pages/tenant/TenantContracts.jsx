import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Search } from 'lucide-react';
import contractService from '../../services/contractService';
import TenantContractCard from '../../components/tenant/TenantContractCard';
import ContractEndingNotice from '../../components/tenant/ContractEndingNotice';
import { Spinner } from '../../components/ui';

const STATUS_LABEL = {
    signed_by_tenant: { text: 'Chờ chủ nhà ký', badge: 'bg-amber-100 text-amber-700' },
    active: { text: 'Đang hiệu lực', badge: 'bg-green-100 text-green-700' },
    expired: { text: 'Đã hết hạn', badge: 'bg-gray-200 text-gray-600' },
    terminated: { text: 'Đã chấm dứt', badge: 'bg-red-100 text-red-700' },
};
const dateVN = (value) => (value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString('vi-VN') : '—');

// The contract the tenant is under now, in full. Contracts for other rooms (a move that is
// signed but not started yet, or earlier ones) are listed below it.
const TenantContracts = () => {
    const [contract, setContract] = useState(null);
    const [others, setOthers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        let active = true;
        Promise.all([
            contractService.getCurrentTenantContract(),
            contractService.getTenantContracts().catch(() => []),
        ])
            .then(([current, all]) => {
                if (!active) return;
                setContract(current);
                setOthers((all || []).filter((item) => item.contract_id !== current?.contract_id));
            })
            .catch(() => { if (active) setError('Không tải được hợp đồng.'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, []);

    return (
        <div className="min-h-screen bg-[#faf8ff]" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            <header className="flex items-center h-16 px-6 md:px-8 bg-[#faf8ff] border-b border-[#c3c6d7]">
                <h2 className="text-2xl font-bold text-[#191b23]">Hợp đồng thuê nhà</h2>
            </header>

            <div className="p-6 md:p-8 max-w-[1280px] mx-auto space-y-6">
                {loading ? (
                    <div className="flex items-center justify-center h-[50vh]"><Spinner size="lg" /></div>
                ) : error ? (
                    <p className="text-center text-[#ba1a1a] font-semibold py-20">{error}</p>
                ) : (
                    <>
                        {contract?.status === 'active' && <ContractEndingNotice endDate={contract.end_date} />}

                        {!contract ? (
                            <div className="flex flex-col items-center justify-center text-center py-20">
                                <div className="w-20 h-20 rounded-2xl border border-[#c3c6d7] flex items-center justify-center text-[#737686] mb-6">
                                    <FileText size={32} />
                                </div>
                                <h3 className="text-xl font-bold text-[#191b23] mb-2">Chưa có hợp đồng</h3>
                                <p className="text-sm text-[#434655] mb-6">Bạn chưa có hợp đồng thuê phòng nào đang hiệu lực.</p>
                                <Link to="/guest/discover" className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#2563eb] text-white rounded-lg text-sm font-medium hover:bg-[#004ac6] transition-colors">
                                    <Search size={16} /> Tìm phòng
                                </Link>
                            </div>
                        ) : (
                            <TenantContractCard contract={contract} />
                        )}

                        {others.length > 0 && (
                            <section aria-labelledby="other-contracts">
                                <h3 id="other-contracts" className="mb-3 text-lg font-bold text-[#191b23]">Hợp đồng khác</h3>
                                <ul className="divide-y divide-[#e2e8f0] rounded-xl border border-[#e2e8f0] bg-white">
                                    {others.map((item) => {
                                        const status = STATUS_LABEL[item.status] || { text: item.status, badge: 'bg-gray-100 text-gray-600' };
                                        return (
                                            <li key={item.contract_id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-[#191b23]">{item.building_name} - Phòng {item.room_number}</p>
                                                    <p className="text-sm text-[#434655]">{dateVN(item.start_date)} - {dateVN(item.end_date)}</p>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${status.badge}`}>{status.text}</span>
                                                    <Link to={`/tenant/my-contract/${item.contract_id}`} className="rounded-lg border border-[#e2e8f0] px-4 py-2 text-sm font-semibold text-[#2563eb] transition-colors hover:bg-[#eff4ff]">
                                                        Xem hợp đồng
                                                    </Link>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export default TenantContracts;
