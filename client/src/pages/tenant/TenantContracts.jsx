import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import contractService from '../../services/contractService';
import TenantContractCard from '../../components/tenant/TenantContractCard';
import { Spinner } from '../../components/ui';

// Shows only the contract the tenant is currently under (active, or signed and
// waiting for the landlord) — not their history.
const TenantContracts = () => {
    const [contract, setContract] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        let active = true;
        contractService.getCurrentTenantContract()
            .then((data) => { if (active) setContract(data); })
            .catch(() => { if (active) setError('Không tải được hợp đồng.'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, []);

    return (
        <div className="min-h-screen bg-[#faf8ff]" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            <header className="flex items-center h-16 px-6 md:px-8 bg-[#faf8ff] border-b border-[#c3c6d7]">
                <h2 className="text-2xl font-bold text-[#191b23]">Hợp đồng thuê nhà</h2>
            </header>

            <div className="p-6 md:p-8 max-w-[1280px] mx-auto">
                {loading ? (
                    <div className="flex items-center justify-center h-[50vh]"><Spinner size="lg" /></div>
                ) : error ? (
                    <p className="text-center text-[#ba1a1a] font-semibold py-20">{error}</p>
                ) : !contract ? (
                    <div className="flex flex-col items-center justify-center text-center py-20">
                        <div className="w-20 h-20 rounded-2xl border border-[#c3c6d7] flex items-center justify-center text-[#737686] mb-6">
                            <FileText size={32} />
                        </div>
                        <h3 className="text-xl font-bold text-[#191b23] mb-2">Chưa có hợp đồng</h3>
                        <p className="text-sm text-[#434655] mb-6">Bạn chưa có hợp đồng thuê phòng nào đang hiệu lực.</p>
                        <Link to="/tenant/dashboard" className="px-6 py-2.5 bg-[#2563eb] text-white rounded-lg text-sm font-medium hover:bg-[#004ac6] transition-colors">
                            Về Tổng quan
                        </Link>
                    </div>
                ) : (
                    <TenantContractCard contract={contract} />
                )}
            </div>
        </div>
    );
};

export default TenantContracts;
