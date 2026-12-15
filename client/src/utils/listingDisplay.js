import { Star, TrendingUp } from 'lucide-react';

const formatCurrency = (value) => new Intl.NumberFormat('vi-VN').format(Number(value || 0));

// "12.5tr" kiểu viết tắt dùng xuyên suốt card và sidebar.
export const formatPriceCompact = (price) => {
  const p = Number(price || 0);
  if (p >= 1000000) {
    const millions = p / 1000000;
    return `${millions.toFixed(1).replace(/\.0$/, '')}tr`;
  }
  return `${formatCurrency(p)}đ`;
};

export const splitImages = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return value.split(',').map(s => s.trim()).filter(Boolean);
    }
  }
  return [];
};

export const isPremiumActive = (item) => Boolean(item.premium_until && new Date(item.premium_until) > new Date());

// Chủ trọ mua gói quảng bá (premium_services: featured / top_rank / super_vip) qua
// "Đẩy Tin Quảng Cáo" ở trang Quản lý tin đăng; listingModel join ra premium_badge
// = badge_type thật đang còn hiệu lực (premium_until > now). Badge hiển thị đúng
// theo gói đã mua, không gắn cứng "VIP" cho mọi tin được quảng bá.
export const getPremiumBadge = (item) => {
  if (!isPremiumActive(item)) return null;
  switch (item.premium_badge) {
    case 'super_vip':
      return { label: 'VIP', className: 'bg-[#943700]', Icon: Star, filled: true };
    case 'top_rank':
      return { label: 'Tin Top', className: 'bg-[#515d81]', Icon: TrendingUp, filled: false };
    case 'featured':
    default:
      return { label: 'Nổi bật', className: 'bg-[var(--primary)]', Icon: null, filled: false };
  }
};

// Tin nổi bật: chỉ tin đang có gói quảng bá còn hạn, ưu tiên chủ trọ uy tín cao, tối đa 3 tin.
export const pickFeaturedListings = (items, excludeRoomId = null) => items
  .filter(item => isPremiumActive(item) && Number(item.room_id) !== Number(excludeRoomId))
  .sort((a, b) => Number(b.reputation_score || 0) - Number(a.reputation_score || 0))
  .slice(0, 3);
