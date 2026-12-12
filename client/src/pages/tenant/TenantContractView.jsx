import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CircleAlert } from 'lucide-react';
import contractService from '../../services/contractService';
import TenantContractCard from '../../components/tenant/TenantContractCard';
import { Spinner } from '../../components/ui';

const TenantContractView = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [contract, setContract] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let active = true;
        contractService.getContractDetail(id)
            .then((data) => { if (active) setContract(data); })
            .catch(() => { if (active) setContract(null); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [id]);

    return (
        <div className="min-h-screen bg-[#faf8ff]" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            <header className="flex items-center gap-3 h-16 px-6 md:px-8 bg-[#faf8ff] border-b border-[#c3c6d7]">
                <button onClick={() => navigate(-1)} className="p-2 rounded-lg hover:bg-[#f3f3fe]" aria-label="Quay lại">
                    <ArrowLeft size={18} />
                </button>
                <h2 className="text-2xl font-bold text-[#191b23]">Hợp đồng thuê nhà</h2>
            </header>

            <div className="p-6 md:p-8 max-w-[1280px] mx-auto">
                {loading ? (
                    <div className="flex items-center justify-center h-[50vh]"><Spinner size="lg" /></div>
                ) : contract ? (
                    <TenantContractCard contract={contract} />
                ) : (
                    <div className="flex flex-col items-center justify-center text-center py-20 text-[#434655]">
                        <CircleAlert size={48} className="mb-4 text-[#ba1a1a]" />
                        <p className="font-bold">Không tìm thấy thông tin hợp đồng</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default TenantContractView;
