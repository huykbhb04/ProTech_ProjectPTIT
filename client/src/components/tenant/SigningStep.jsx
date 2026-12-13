import React from 'react';
import { Card, CardHeader, CommitCheck, SignatureField } from '../contract/signingUi';

// Step 4 of online signing: the four commitments and the hand-drawn signature.
const SigningStep = ({ duration, occupants, commits, onToggle, padRef, onBack }) => {
    const commitments = [
        ['read', 'Tôi đã đọc và hiểu toàn bộ nội dung hợp đồng thuê phòng.'],
        ['agree', `Tôi đồng ý với tất cả điều khoản, thời hạn ${duration} tháng và số người ở là ${occupants} người.`],
        ['correct', 'Tôi xác nhận thông tin cá nhân đã cung cấp là hoàn toàn chính xác và trung thực.'],
        ['legal', 'Tôi hiểu rằng chữ ký điện tử này có giá trị pháp lý theo quy định của pháp luật Việt Nam.'],
    ];

    return (
        <div className="flex flex-col gap-6">
            <Card>
                <CardHeader mark="4" title="CAM KẾT VÀ XÁC NHẬN" />

                <div className="mb-8 flex flex-col gap-3">
                    {commitments.map(([key, text]) => (
                        <CommitCheck key={key} checked={commits[key]} onChange={() => onToggle(key)}>{text}</CommitCheck>
                    ))}
                </div>

                <SignatureField title="Ký tên xác nhận" padRef={padRef} />
                <p className="mt-3 text-center text-sm italic text-[#434655]">
                    Bằng việc ký tên, bạn đồng ý ràng buộc bởi tất cả các điều khoản của hợp đồng.
                </p>
            </Card>

            <button type="button" onClick={onBack} className="rounded-lg border border-[#c3c6d7] bg-white px-6 py-3.5 text-sm font-medium uppercase text-[#434655] hover:bg-surface-low">
                ← Quay lại
            </button>
        </div>
    );
};

export default SigningStep;
