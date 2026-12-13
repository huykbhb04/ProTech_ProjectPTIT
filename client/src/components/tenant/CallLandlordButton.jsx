import React from 'react';
import { Phone } from 'lucide-react';

const CallLandlordButton = ({ name, phone, className = '' }) => {
    if (!phone) {
        return <p className="text-sm text-[#434655]">{name} chưa có số điện thoại, hãy nhắn tin trong mục Tin nhắn.</p>;
    }
    return (
        <a
            href={`tel:${phone}`}
            className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#2563eb] hover:bg-[#004ac6] text-white text-sm font-semibold ${className}`}
        >
            <Phone size={16} />
            Gọi chủ trọ {phone}
        </a>
    );
};

export default CallLandlordButton;
