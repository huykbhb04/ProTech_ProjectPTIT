import { Link } from 'react-router-dom';
import { Flame } from 'lucide-react';
import { formatPriceCompact, getPremiumBadge, splitImages } from '../../utils/listingDisplay';

const fallbackImage = 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?q=80&w=2670&auto=format&fit=crop';

/** Khối "Tin nổi bật" dùng chung cho trang Khám phá và trang chi tiết tin. */
const FeaturedListings = ({ items, onViewAll }) => {
  if (!items.length) return null;
  return (
    <div className="rounded-card border border-[#e2e8f0] bg-white p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-[18px] font-bold text-[#191b23]">
          <Flame size={20} className="text-[var(--primary)]" /> Tin nổi bật
        </h3>
        <button type="button" onClick={onViewAll} className="text-[13px] font-medium text-[var(--primary)] hover:underline">
          Xem tất cả
        </button>
      </div>
      <div className="space-y-0">
        {items.map((item, index) => {
          const cover = splitImages(item.images)[0] || fallbackImage;
          const badge = getPremiumBadge(item);
          return (
            <Link
              key={item.listing_id}
              to={`/guest/room/${item.room_id}`}
              className={`group flex gap-3 ${index > 0 ? 'border-t border-[#e2e8f0]/60 pt-3 mt-3' : ''}`}
            >
              <div className="relative w-20 h-20 rounded-lg overflow-hidden shrink-0 bg-slate-100">
                <img src={cover} alt={item.title} className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" />
                {badge && (
                  <span className={`absolute top-1 left-1 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${badge.className}`}>
                    {badge.Icon && <badge.Icon size={10} fill={badge.filled ? 'currentColor' : 'none'} />} {badge.label}
                  </span>
                )}
              </div>
              <div className="flex-1 min-w-0 flex flex-col justify-between">
                <div>
                  <h4 className="text-[14px] font-semibold text-[#191b23] truncate group-hover:text-[var(--primary)] transition-colors">{item.title}</h4>
                  <p className="text-[#737686] text-[12px] truncate">{item.building_name || item.address || 'Đang cập nhật'}</p>
                </div>
                <p className="text-[#191b23] font-bold text-[15px]">
                  {formatPriceCompact(item.rent_price)}<span className="text-[12px] font-normal text-[#737686]">/tháng</span>
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
};

export default FeaturedListings;
