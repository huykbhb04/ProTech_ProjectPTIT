import React from 'react';
import { BadgeCheck, Calendar, MessageCircle, Phone, ShieldAlert } from 'lucide-react';
import ReputationBadge from '../common/ReputationBadge';

const ago = (ms) => {
    const minutes = Math.floor(Math.max(0, Date.now() - ms) / 60000);
    if (minutes < 1) return 'vừa xong';
    if (minutes < 60) return `${minutes} phút trước`;
    if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} giờ trước`;
    return `${Math.floor(minutes / (60 * 24))} ngày trước`;
};

// presence is null when the server has never seen this account online, or cannot ask.
const activity = (presence) => {
    if (presence?.online) return 'Đang hoạt động';
    if (presence?.last_seen) return `Hoạt động ${ago(presence.last_seen)}`;
    return 'Chưa có dữ liệu';
};

const CONTACT = 'flex items-center justify-center gap-2 rounded-[14px] border border-[#c3c6d7] px-4 py-3 text-[14px] font-semibold text-[#004ac6] hover:bg-[#f3f3fe]';

const LandlordCard = ({ listing, hasBooking, onBooking, onMessage }) => {
    const profile = listing.landlord_profile;
    const online = Boolean(profile?.presence?.online);

    return (
        <div className="rounded-[14px] border border-[#e2e8f0] bg-white p-6 shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05)]">
            <div className="mb-5 flex items-center gap-4">
                <div className="relative shrink-0">
                    <img
                        className="h-16 w-16 rounded-full border border-[#c3c6d7] bg-[#f3f3fe] object-cover"
                        src={listing.landlord_avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(listing.landlord_name || 'Host')}&background=004ac6&color=fff`}
                        alt=""
                    />
                    {online && <span className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-500" />}
                </div>
                <div className="min-w-0">
                    <h4 className="truncate text-[20px] font-semibold text-[#191b23]">{listing.landlord_name}</h4>
                    {profile && (
                        <span className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold ${
                            profile.is_verified ? 'bg-emerald-50 text-emerald-700' : 'bg-[#f3f3fe] text-[#434655]'
                        }`}>
                            {profile.is_verified ? <BadgeCheck size={14} /> : <ShieldAlert size={14} />}
                            {profile.is_verified ? 'Đã xác thực' : 'Chưa xác thực'}
                        </span>
                    )}
                </div>
            </div>

            {profile && (
                <dl className="mb-6 divide-y divide-[#e2e8f0] border-y border-[#e2e8f0] text-[14px]">
                    {[
                        ['Điểm uy tín', profile.reputation_score != null ? `${profile.reputation_score}/100` : null],
                        ['Tin đang đăng', `${profile.listing_count} tin`],
                        ['Trạng thái', activity(profile.presence)],
                        ['Tham gia từ', new Date(String(profile.joined_at).replace(' ', 'T')).toLocaleDateString('vi-VN')],
                    ].filter(([, value]) => value !== null).map(([label, value]) => (
                        <div key={label} className="flex items-center justify-between gap-4 py-2.5">
                            <dt className="text-[#737686]">{label}</dt>
                            <dd className={`text-right font-semibold ${label === 'Trạng thái' && online ? 'text-emerald-700' : 'text-[#191b23]'}`}>{value}</dd>
                        </div>
                    ))}
                </dl>
            )}

            <div className="space-y-3">
                <button onClick={onBooking} disabled={hasBooking} className={`flex w-full items-center justify-center gap-2 rounded-[14px] px-4 py-4 text-[14px] font-semibold transition-colors ${hasBooking ? 'border border-amber-200 bg-amber-50 text-amber-700' : 'bg-[#2563eb] text-white hover:opacity-90'}`}>
                    <Calendar size={18} /> Đặt lịch xem phòng
                </button>
                <div className="grid grid-cols-2 gap-3">
                    <a href={`tel:${listing.landlord_phone || ''}`} className={CONTACT}>
                        <Phone size={18} /> Gọi điện
                    </a>
                    <button onClick={onMessage} className={CONTACT}>
                        <MessageCircle size={18} /> Nhắn tin
                    </button>
                </div>
            </div>
        </div>
    );
};

export default LandlordCard;
