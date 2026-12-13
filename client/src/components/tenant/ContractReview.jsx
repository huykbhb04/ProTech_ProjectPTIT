import React, { useState } from 'react';
import { ArrowRight, Eye, FileText, Mail, Phone, User } from 'lucide-react';
import { Card, CardHeader, FinanceCard, PropertyCard, TermsModal } from '../contract/signingUi';

// Step 1 of online signing: what is being rented, from whom and for how much.
const ContractReview = ({ contract, terms, onNext }) => {
    const [showTerms, setShowTerms] = useState(false);

    const landlord = [
        { Icon: User, value: contract.landlord_name },
        { Icon: Phone, value: contract.landlord_phone },
        { Icon: Mail, value: contract.landlord_email },
    ].filter(row => row.value);

    return (
        <div className="flex flex-col gap-6">
            <PropertyCard contract={contract} />

            <Card>
                <CardHeader mark={<User size={18} />} title="BÊN CHO THUÊ (BÊN A)" />
                <ul className="divide-y divide-[#c3c6d7]/40">
                    {landlord.map(({ Icon, value }) => (
                        <li key={value} className="flex items-center gap-3 py-3">
                            {Icon && <Icon size={20} className="shrink-0 text-[#434655]" />}
                            <span className="min-w-0 break-words text-[#191b23]">{value}</span>
                        </li>
                    ))}
                </ul>
            </Card>

            <FinanceCard contract={contract} endLabel="Ngày kết thúc (gốc)" />

            <Card>
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="flex items-start gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#dae2ff] text-[#004ac6]"><FileText size={18} /></span>
                        <div>
                            <h2 className="text-xl font-bold text-[#191b23] sm:text-2xl">ĐIỀU KHOẢN HỢP ĐỒNG</h2>
                            <p className="mt-1 text-sm text-[#434655]">
                                {terms.length > 0 ? 'Vui lòng đọc kỹ các điều khoản trước khi tiếp tục' : 'Chưa có điều khoản cụ thể từ chủ nhà.'}
                            </p>
                        </div>
                    </div>
                    {terms.length > 0 && (
                        <button type="button" onClick={() => setShowTerms(true)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[#c3c6d7] bg-[#f3f3fe] px-4 py-2.5 text-sm font-medium text-[#004ac6] hover:bg-[#dae2ff]/60">
                            <Eye size={18} className="shrink-0" />
                            Xem chi tiết điều khoản hợp đồng
                        </button>
                    )}
                </div>
            </Card>

            <button type="button" onClick={onNext} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-6 py-4 text-sm font-medium uppercase text-white hover:bg-[#004ac6]">
                Tiếp theo: Thông tin cá nhân <ArrowRight size={18} />
            </button>

            {showTerms && <TermsModal terms={terms} onClose={() => setShowTerms(false)} />}
        </div>
    );
};

export default ContractReview;
