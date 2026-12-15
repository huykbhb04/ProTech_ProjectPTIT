import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { toast } from 'react-hot-toast';
import {
  ArrowUpDown,
  Award,
  BadgeCheck,
  Banknote,
  Bed,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CreditCard,
  FileText,
  Flame,
  Heart,
  Home,
  MapPin,
  MessageCircle,
  ParkingCircle,
  PawPrint,
  Refrigerator,
  Ruler,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  TrendingUp,
  Users2,
  WashingMachine,
  Wind,
} from 'lucide-react';
import api from '../../services/api';
import listingService from '../../services/listingService';
import { toggleSaveListing } from '../../features/savedListings/savedListingsSlice';
import Footer from '../../components/layout/Footer';
import SearchHeader from '../../components/tenant/SearchHeader';
import { useWardArea } from '../../components/tenant/useWardArea';
import { byCloseness, listingsAround } from '../../utils/wardArea';
import provincesData from '../../data/vietnam_provinces.json';
import { categoryIdsUnder, resolveQuickCategoryTabs } from '../../utils/quickCategories';
import { getRoleBasePath, canSaveListings } from '../../utils/rolePaths';
import ReputationBadge from '../../components/common/ReputationBadge';

const removeAccents = (str) => {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase();
};

const cleanLocationName = (name) => {
  if (!name) return '';
  let cleaned = removeAccents(name);
  cleaned = cleaned.replace(/^(quan|huyen|thanh pho|tp|tinh|thi xa|phuong|xa)\s+/i, '');
  return cleaned.trim();
};

const LocationSelector = ({ value, onChange, onSelectLocation }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedProvince, setSelectedProvince] = useState(null);
  const [filterText, setFilterText] = useState('');
  const [inputValue, setInputValue] = useState(value || '');

  // Synchronize local input value when parent value changes (like resetting filters)
  useEffect(() => {
    if (value === '') {
      setInputValue('');
      setSelectedProvince(null);
      setFilterText('');
    } else if (value && value !== inputValue && !selectedProvince) {
      setInputValue(value);
    }
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      const selector = document.getElementById('location-selector-container');
      if (selector && !selector.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredProvinces = useMemo(() => {
    if (!filterText) return provincesData;
    return provincesData.filter(p => 
      removeAccents(p.name).includes(removeAccents(filterText))
    );
  }, [filterText]);

  const filteredDistricts = useMemo(() => {
    if (!selectedProvince) return [];
    if (!filterText) return selectedProvince.districts;
    return selectedProvince.districts.filter(d => 
      removeAccents(d.name).includes(removeAccents(filterText))
    );
  }, [selectedProvince, filterText]);

  const handleSelectProvince = (prov) => {
    setSelectedProvince(prov);
    setFilterText('');
    setInputValue(''); // Clear input text so they can type district name
    onSelectLocation({ province: prov.name, district: null });
  };

  const handleSelectDistrict = (dist) => {
    if (dist === 'all') {
      onSelectLocation({ province: selectedProvince.name, district: null });
      setInputValue(selectedProvince.name);
    } else {
      onSelectLocation({ province: selectedProvince.name, district: dist.name });
      setInputValue(`${dist.name}, ${selectedProvince.name}`);
    }
    setIsOpen(false);
    setSelectedProvince(null);
    setFilterText('');
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    setInputValue(val);
    setFilterText(val);
    setIsOpen(true);
    
    // Only update parent search term if they are in province selection mode
    if (!selectedProvince) {
      onChange(val);
    }
  };

  const handleBackToProvinces = () => {
    setSelectedProvince(null);
    setFilterText('');
    setInputValue('');
    onChange('');
  };

  return (
    <div id="location-selector-container" className="relative flex-1 min-w-0">
      <input
        value={inputValue}
        onChange={handleInputChange}
        onFocus={() => setIsOpen(true)}
        placeholder="Khu vực (Quận, Phường...)"
        className="w-full border-none bg-transparent p-0 py-3 text-[16px] outline-none placeholder:text-[#737686]"
      />

      {isOpen && (
        <div className="absolute left-0 mt-2 z-50 w-[290px] sm:w-[420px] max-h-[320px] overflow-y-auto rounded-[12px] border border-[#e2e8f0] bg-white p-3 shadow-[0_12px_30px_rgba(0,0,0,0.15)] no-scrollbar">
          {selectedProvince ? (
            <div>
              <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-2 mb-2">
                <button 
                  type="button"
                  onClick={handleBackToProvinces} 
                  className="flex items-center gap-1 text-[13px] font-bold text-[var(--primary)] hover:underline"
                >
                  <ChevronLeft size={16} /> Quay lại
                </button>
                <span className="text-[12px] font-semibold text-gray-500 line-clamp-1">{selectedProvince.name}</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-[220px] overflow-y-auto pr-1 no-scrollbar">
                <button 
                  type="button"
                  onClick={() => handleSelectDistrict('all')}
                  className="col-span-2 text-left text-[13px] px-3 py-2.5 rounded-lg bg-[var(--primary)]/5 text-[var(--primary)] font-bold hover:bg-[var(--primary)]/10 transition-colors"
                >
                  Tất cả tại {selectedProvince.name}
                </button>
                {filteredDistricts.length > 0 ? (
                  filteredDistricts.map(d => (
                    <button 
                      key={d.code}
                      type="button"
                      onClick={() => handleSelectDistrict(d)}
                      className="text-left text-[13px] px-3 py-2 rounded-lg hover:bg-[var(--primary)]/5 hover:text-[var(--primary)] transition-colors line-clamp-1 text-gray-700 font-medium"
                    >
                      {d.name}
                    </button>
                  ))
                ) : (
                  <div className="col-span-2 text-center text-gray-400 py-4 text-[13px]">Không tìm thấy quận/huyện nào</div>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div className="text-[12px] font-bold text-gray-400 uppercase tracking-wider mb-2 px-1">Chọn Tỉnh / Thành phố</div>
              <div className="grid grid-cols-2 gap-1.5 max-h-[240px] overflow-y-auto pr-1 no-scrollbar">
                {filteredProvinces.length > 0 ? (
                  filteredProvinces.map(p => (
                    <button 
                      key={p.code}
                      type="button"
                      onClick={() => handleSelectProvince(p)}
                      className="text-left text-[13px] px-3 py-2 rounded-lg hover:bg-[var(--primary)]/5 hover:text-[var(--primary)] transition-colors line-clamp-1 text-gray-700 font-semibold"
                    >
                      {p.name}
                    </button>
                  ))
                ) : (
                  <div className="col-span-2 text-center text-gray-400 py-4 text-[13px]">Không tìm thấy tỉnh/thành nào</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const PRICE_SLIDER_MAX = 20000000; // "20tr+" trên thanh trượt nghĩa là không giới hạn giá trên

const AREA_RANGES = [
  { id: 'all', label: 'Tất cả', min: 0, max: Infinity },
  { id: 'under_20', label: '< 20m²', min: 0, max: 20 },
  { id: '20_to_35', label: '20 – 35m²', min: 20, max: 35 },
  { id: 'over_35', label: '> 35m²', min: 35, max: Infinity },
];

// Khớp theo cột boolean thật của phòng khi có, và dự phòng bằng so khớp từ khóa trong
// chuỗi tiện nghi tự do (dữ liệu tin đăng cũ lưu tiện nghi dạng mảng chuỗi tiếng Việt).
const AMENITY_CHIPS = [
  { id: 'air_conditioner', label: 'Điều hòa', icon: Wind, boolKeys: ['has_ac'], keywords: ['dieu hoa'] },
  { id: 'fridge', label: 'Tủ lạnh', icon: Refrigerator, boolKeys: [], keywords: ['tu lanh', 'fridge'] },
  { id: 'washing_machine', label: 'Máy giặt', icon: WashingMachine, boolKeys: [], keywords: ['may giat'] },
  { id: 'balcony', label: 'Ban công', icon: Sun, boolKeys: ['has_balcony'], keywords: ['ban cong'] },
  { id: 'elevator', label: 'Thang máy', icon: ArrowUpDown, boolKeys: ['has_elevator', 'building_has_elevator'], keywords: ['thang may'] },
  { id: 'parking', label: 'Để xe', icon: ParkingCircle, boolKeys: ['has_parking'], keywords: ['bai xe', 'cho do xe', 'de xe', 'gui xe', 'cho o to'] },
];

const COMMITMENTS = [
  { icon: BadgeCheck, title: 'Thông tin xác thực', desc: 'Tin đăng được kiểm duyệt trước khi hiển thị.' },
  { icon: Clock3, title: 'Hỗ trợ 24/7', desc: 'Đội ngũ hỗ trợ sẵn sàng trong quá trình thuê.' },
  { icon: ShieldCheck, title: 'Hợp đồng pháp lý', desc: 'Quy trình an toàn cho thuê dài hạn và ngắn hạn.' },
  { icon: Award, title: 'Thủ tục nhanh gọn', desc: 'Đặt lịch, giữ phòng và xác nhận thuê nhanh.' },
];

const defaultHeroImage = 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?q=80&w=2670&auto=format&fit=crop';

const formatCurrency = (value) => new Intl.NumberFormat('vi-VN').format(Number(value || 0));

// "12.5tr" kiểu viết tắt dùng xuyên suốt card và sidebar, khớp mockup.
const formatPriceCompact = (price) => {
  const p = Number(price || 0);
  if (p >= 1000000) {
    const millions = p / 1000000;
    return `${millions.toFixed(1).replace(/\.0$/, '')}tr`;
  }
  return `${formatCurrency(p)}đ`;
};

const timeAgo = (dateString, currentNow) => {
  if (!dateString) return 'Vừa xong';
  const now = currentNow || new Date();
  const posted = new Date(dateString);
  const diffMs = now - posted;
  
  if (diffMs < 0) return 'Vừa xong';
  const diffMins = Math.floor(diffMs / 60000);
  
  if (diffMins < 1) return 'Vừa xong';
  if (diffMins < 60) return `${diffMins} phút trước`;
  
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} ngày trước`;
};

// Chủ trọ mua gói quảng bá (premium_services: featured / top_rank / super_vip) qua
// "Đẩy Tin Quảng Cáo" ở trang Quản lý tin đăng; listingModel join ra premium_badge
// = badge_type thật đang còn hiệu lực (premium_until > now). Badge hiển thị đúng
// theo gói đã mua, không gắn cứng "VIP" cho mọi tin được quảng bá.
const getPremiumBadge = (item) => {
  if (!item.premium_until || new Date(item.premium_until) <= new Date()) return null;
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

const amenityText = (item) => {
  let raw = item.amenities;
  try {
    raw = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    raw = [];
  }
  if (Array.isArray(raw)) return removeAccents(raw.join(' '));
  if (raw && typeof raw === 'object') return removeAccents(Object.keys(raw).join(' '));
  return '';
};

const matchesAmenityChip = (item, chip) => {
  if (chip.boolKeys.some(key => Number(item[key]) === 1)) return true;
  const text = amenityText(item);
  return chip.keywords.some(k => text.includes(k));
};

const splitImages = (value) => {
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

const distanceText = meters => (meters < 1000
  ? `${Math.max(100, Math.round(meters / 100) * 100)} m`
  : `${(meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`);

const ListingCard = ({ item, ward, saved, onToggleSave }) => {
  const images = splitImages(item.images);
  const cover = images[0] || defaultHeroImage;
  const badge = getPremiumBadge(item);

  return (
    <div className="group overflow-hidden rounded-card border border-[#e2e8f0] bg-white transition-shadow duration-300 hover:shadow-lg">
      <Link to={`/guest/room/${item.room_id}`} className="block">
        <div className="relative aspect-[4/5] overflow-hidden bg-slate-100">
          <img src={cover} alt={item.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
          {badge && (
            <div className="absolute left-4 top-4">
              <span className={`inline-flex items-center gap-1 rounded-full ${badge.className} px-3 py-1 text-[11px] font-semibold text-white shadow-sm`}>
                {badge.Icon && <badge.Icon size={12} fill={badge.filled ? 'currentColor' : 'none'} />} {badge.label}
              </span>
            </div>
          )}
          {onToggleSave && (
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggleSave(item.listing_id);
              }}
              className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-md transition-colors hover:text-[#ba1a1a]"
              aria-label={saved ? 'Bỏ lưu tin' : 'Lưu tin'}
            >
              <Heart size={18} className={saved ? 'fill-[#ba1a1a] text-[#ba1a1a]' : ''} />
            </button>
          )}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-4">
            <p className="text-[13px] font-medium text-white line-clamp-1">{item.building_name || item.address || 'Đang cập nhật địa chỉ'}</p>
          </div>
          <ReputationBadge score={item.reputation_score} className="absolute bottom-12 left-4 shadow-sm" />
        </div>
      </Link>
      <div className="p-4">
        <Link to={`/guest/room/${item.room_id}`}>
          <h4 className="mb-2 truncate text-[18px] font-semibold text-[#191b23] transition-colors group-hover:text-[var(--primary)]">{item.title}</h4>
        </Link>
        <div className="mb-4 flex items-center gap-4 text-[14px] text-[#737686]">
          <span className="inline-flex items-center gap-1"><Ruler size={18} /> {item.area ? `${item.area}m²` : 'Đang cập nhật'}</span>
          <span className="inline-flex items-center gap-1"><Bed size={18} /> {item.bedrooms ? `${item.bedrooms} PN` : '1 PN'}</span>
        </div>
        {ward && (item.inWard || item.distance != null) && (
          <p className="-mt-2 mb-3 flex items-center gap-1 text-[13px] font-medium text-[var(--primary)]">
            <MapPin size={14} className="shrink-0" />
            <span className="truncate">{item.inWard ? `Trong ${ward}` : `${distanceText(item.distance)} tới ${ward}`}</span>
          </p>
        )}
        <div className="flex items-center justify-between border-t border-[#e2e8f0] pt-4">
          <div className="flex flex-col">
            <span className="text-[12px] text-[#737686]">Giá thuê</span>
            <span className="text-[24px] font-bold text-[var(--primary)]">
              {formatPriceCompact(item.rent_price)}<span className="text-[14px] font-normal text-[#737686]">/tháng</span>
            </span>
          </div>
          <Link to={`/guest/room/${item.room_id}`} className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#dae2ff] text-[#0c1a3a] transition-colors hover:bg-[var(--primary)] hover:text-white" aria-label="Xem chi tiết">
            <ChevronRight size={20} />
          </Link>
        </div>
      </div>
    </div>
  );
};

const InlineFilterPanel = ({
  priceMax,
  setPriceMax,
  areaBucket,
  setAreaBucket,
  selectedAmenities,
  toggleAmenity,
  petsOnly,
  setPetsOnly,
  roommateOnly,
  setRoommateOnly,
  windowOnly,
  setWindowOnly,
  onReset,
}) => (
  <div className="rounded-card border border-[#e2e8f0] bg-white p-5">
    <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-3">
      <div>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[18px] font-bold text-[#191b23]">Khoảng giá</h3>
          <span className="rounded-full bg-[var(--primary)]/10 px-2.5 py-0.5 text-[12px] font-semibold text-[var(--primary)]">
            {priceMax >= PRICE_SLIDER_MAX ? `0 – ${PRICE_SLIDER_MAX / 1000000}tr+` : `0 – ${Math.round(priceMax / 1000000)}tr`}
          </span>
        </div>
        <div className="px-2">
          <input
            type="range"
            min="0"
            max={PRICE_SLIDER_MAX / 1000000}
            step="1"
            value={Math.round(priceMax / 1000000)}
            onChange={(e) => setPriceMax(Number(e.target.value) * 1000000)}
            className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-[#e1e2ed] accent-[var(--primary)]"
          />
          <div className="mt-3 flex justify-between text-[12px] font-medium text-[#737686]">
            <span>0 tr</span>
            <span>20 tr+</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="mb-4 text-[18px] font-bold text-[#191b23]">Diện tích</h3>
        <div className="flex flex-wrap gap-2">
          {AREA_RANGES.map(range => (
            <button
              key={range.id}
              type="button"
              onClick={() => setAreaBucket(range.id)}
              className={`rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition-colors ${areaBucket === range.id ? 'border-[var(--primary)] bg-[var(--primary)]/5 text-[var(--primary)]' : 'border-[#e2e8f0] text-[#434655] hover:border-gray-300'}`}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-4 text-[18px] font-bold text-[#191b23]">Tiện nghi</h3>
        <div className="flex flex-wrap gap-2">
          {AMENITY_CHIPS.map(chip => {
            const active = selectedAmenities.includes(chip.id);
            const Icon = chip.icon;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => toggleAmenity(chip.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors ${active ? 'border-[var(--primary)] bg-[var(--primary)]/5 text-[var(--primary)]' : 'border-[#e2e8f0] text-[#434655] hover:border-gray-300'}`}
              >
                <Icon size={14} /> {chip.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>

    <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#e2e8f0] pt-4">
      <div className="flex flex-wrap items-center gap-6">
        <label className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#191b23]">
          <input type="checkbox" checked={petsOnly} onChange={(e) => setPetsOnly(e.target.checked)} className="rounded border-[#c3c6d7] text-[var(--primary)] accent-[var(--primary)] focus:ring-0" />
          <PawPrint size={16} className="text-[#737686]" /> Cho phép nuôi thú cưng
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#191b23]">
          <input type="checkbox" checked={roommateOnly} onChange={(e) => setRoommateOnly(e.target.checked)} className="rounded border-[#c3c6d7] text-[var(--primary)] accent-[var(--primary)] focus:ring-0" />
          <Users2 size={16} className="text-[#737686]" /> Ở ghép
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#191b23]">
          <input type="checkbox" checked={windowOnly} onChange={(e) => setWindowOnly(e.target.checked)} className="rounded border-[#c3c6d7] text-[var(--primary)] accent-[var(--primary)] focus:ring-0" />
          <Home size={16} className="text-[#737686]" /> Có cửa sổ
        </label>
      </div>
      <button type="button" onClick={onReset} className="text-[13px] font-semibold text-[#737686] transition-colors hover:text-[var(--primary)]">
        Đặt lại bộ lọc
      </button>
    </div>
  </div>
);

const DiscoverRooms = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const { user } = useSelector(state => state.auth);
  const { savedIds } = useSelector(state => state.savedListings);
  const basePath = getRoleBasePath(user?.role);
  const guestBottomNavItems = [
    { icon: Search, label: 'Tìm phòng', path: '/guest/discover' },
    { icon: Calendar, label: 'Lịch hẹn', path: `${basePath}/bookings` },
    { icon: Users2, label: 'Tìm bạn', path: `${basePath}/roommates` },
    { icon: MessageCircle, label: 'Tin nhắn', path: `${basePath}/messages` },
    { icon: Heart, label: 'Đã lưu', path: `${basePath}/saved`, badge: savedIds.length },
  ];
  const tenantBottomNavItems = [
    { icon: Home, label: 'Tổng quan', path: '/tenant/dashboard' },
    { icon: FileText, label: 'Hợp Đồng', path: '/tenant/contract' },
    { icon: CreditCard, label: 'Ví & Thanh toán', path: '/tenant/bills' },
    { icon: Search, label: 'Trang Chủ', path: '/guest/discover' },
  ];

  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
  const [selectedLocation, setSelectedLocation] = useState(null);
  const categoryParam = searchParams.get('category');
  const selectedCategory = categoryParam || 'all';
  const [priceMax, setPriceMax] = useState(PRICE_SLIDER_MAX);
  const [areaBucket, setAreaBucket] = useState('all');
  const [selectedAmenities, setSelectedAmenities] = useState([]);
  const [petsOnly, setPetsOnly] = useState(false);
  const [roommateOnly, setRoommateOnly] = useState(false);
  const [windowOnly, setWindowOnly] = useState(false);
  const [sortBy, setSortBy] = useState('recommended');
  const [wardArea, setWardArea] = useWardArea();
  const [listings, setListings] = useState([]);
  const [banners, setBanners] = useState([]);
  const [categories, setCategories] = useState([]);
  const [themeConfig, setThemeConfig] = useState({ primary_color: '#004ac6' });
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(12);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(new Date());
    }, 10000); // Cập nhật mỗi 10 giây để đảm bảo thời gian luôn chính xác theo thời gian thực
    return () => clearInterval(interval);
  }, []);

  // Bộ lọc hiển thị dạng panel mở rộng ngay dưới thanh lọc nhanh, áp dụng ngay khi thay đổi.
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  const toggleAmenity = (id) => {
    setSelectedAmenities(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  useEffect(() => {
    const load = async () => {
      try {
        const [listingRes, bannerRes, themeRes, categoriesRes] = await Promise.allSettled([
          listingService.getActiveListings(),
          listingService.getActiveBanners(),
          api.get('/listings/theme'),
          api.get('/categories'),
        ]);

        if (listingRes.status === 'fulfilled') setListings(Array.isArray(listingRes.value) ? listingRes.value : []);
        if (bannerRes.status === 'fulfilled') setBanners(Array.isArray(bannerRes.value) ? bannerRes.value : []);
        if (themeRes.status === 'fulfilled' && themeRes.value?.data) setThemeConfig(themeRes.value.data);
        if (categoriesRes.status === 'fulfilled') setCategories(Array.isArray(categoriesRes.value.data) ? categoriesRes.value.data : []);
      } catch (error) {
        console.error('DiscoverRooms load failed:', error);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  useEffect(() => {
    const s = searchParams.get('search');
    if (s) {
      setSearchTerm(s);
    } else {
      setSearchTerm('');
    }
  }, [searchParams]);

  // The results sit below the hero, so bring them into view when a category or a ward is picked.
  useEffect(() => {
    if ((categoryParam || location.state?.showResults) && !loading) document.getElementById('discover')?.scrollIntoView();
  }, [categoryParam, location.state, loading]);

  // Picking the active category again shows everything.
  const chooseCategory = (id) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (next.get('category') !== id) next.set('category', id);
      else next.delete('category');
      return next;
    });
  };

  // One area at a time: the ward replaces whatever place the search box held.
  const chooseWard = (next) => {
    setWardArea(next);
    if (!next) return;
    setSelectedLocation(null);
    setSearchTerm('');
    document.getElementById('discover')?.scrollIntoView({ behavior: 'smooth' });
  };

  const around = useMemo(() => (wardArea ? listingsAround(listings, wardArea) : listings), [listings, wardArea]);

  const filtered = useMemo(() => {
    const categoryIds = selectedCategory === 'all' ? null : categoryIdsUnder(categories, selectedCategory);
    let result = around.filter(item => {
      let matchesSearch = true;
      if (selectedLocation) {
        const cleanAddress = removeAccents(item.address || '').toLowerCase();
        const cleanBuilding = removeAccents(item.building_name || '').toLowerCase();
        const cleanTitle = removeAccents(item.title || '').toLowerCase();
        
        const cleanProv = cleanLocationName(selectedLocation.province);
        const matchesProv = cleanAddress.includes(cleanProv) || cleanBuilding.includes(cleanProv) || cleanTitle.includes(cleanProv);
        
        if (selectedLocation.district) {
          const cleanDist = cleanLocationName(selectedLocation.district);
          const matchesDist = cleanAddress.includes(cleanDist) || cleanBuilding.includes(cleanDist) || cleanTitle.includes(cleanDist);
          matchesSearch = matchesProv && matchesDist;
        } else {
          matchesSearch = matchesProv;
        }
      } else if (searchTerm) {
        const q = searchTerm.toLowerCase();
        matchesSearch = (item.title || '').toLowerCase().includes(q) || (item.building_name || '').toLowerCase().includes(q) || (item.address || '').toLowerCase().includes(q);
      }
      
      const matchesCategory = !categoryIds || categoryIds.has(item.category_id);
      const matchesPrice = priceMax >= PRICE_SLIDER_MAX || (item.rent_price || 0) <= priceMax;

      const areaRange = AREA_RANGES.find(r => r.id === areaBucket);
      const matchesArea = areaBucket === 'all' || (areaRange && (item.area || 0) >= areaRange.min && (item.area || 0) <= areaRange.max);

      const matchesAmenities = selectedAmenities.length === 0 || selectedAmenities.every(id => {
        const chip = AMENITY_CHIPS.find(c => c.id === id);
        return chip && matchesAmenityChip(item, chip);
      });

      const matchesPets = !petsOnly || Number(item.allow_pets) === 1;
      const matchesRoommate = !roommateOnly || Number(item.max_occupants || 0) >= 2;
      const matchesWindow = !windowOnly || Number(item.has_window) === 1;

      return matchesSearch && matchesCategory && matchesPrice && matchesArea && matchesAmenities && matchesPets && matchesRoommate && matchesWindow;
    });

    const sortFunction = (a, b) => {
      if (sortBy === 'price_asc') return Number(a.rent_price || 0) - Number(b.rent_price || 0);
      if (sortBy === 'price_desc') return Number(b.rent_price || 0) - Number(a.rent_price || 0);
      if (sortBy === 'newest') return new Date(b.created_at || 0) - new Date(a.created_at || 0);

      const aVip = a.premium_until && new Date(a.premium_until) > new Date();
      const bVip = b.premium_until && new Date(b.premium_until) > new Date();

      if (aVip && !bVip) return -1;
      if (!aVip && bVip) return 1;

      // After the promoted listings: nearest the chosen ward, then newest.
      return (wardArea && byCloseness(a, b)) || new Date(b.created_at || 0) - new Date(a.created_at || 0);
    };

    return [...result].sort(sortFunction);
  }, [around, wardArea, categories, searchTerm, selectedLocation, selectedCategory, priceMax, sortBy, areaBucket, selectedAmenities, petsOnly, roommateOnly, windowOnly]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const visibleListings = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [wardArea, searchTerm, selectedCategory, priceMax, itemsPerPage, sortBy, areaBucket, selectedAmenities, petsOnly, roommateOnly, windowOnly]);

  const heroBanner = banners.find(b => b.type === 'home_banner');
  const heroImage = splitImages(heroBanner?.image_url)[0] || defaultHeroImage;
  const heroTitle = heroBanner?.listing_title || 'Khám phá không gian sống hoàn hảo';
  const heroSubtitle = heroBanner?.description || (listings.length ? `Đang có ${listings.length} tin cho thuê chờ bạn.` : 'Tìm phòng trọ, căn hộ và nhà nguyên căn cho thuê.');
  
  const newestListings = useMemo(() => {
    return [...around]
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
      .slice(0, 5);
  }, [around]);

  const featuredListings = useMemo(() => {
    return around
      .filter(item => item.premium_until && new Date(item.premium_until) > new Date())
      .sort((a, b) => Number(b.reputation_score || 0) - Number(a.reputation_score || 0))
      .slice(0, 3);
  }, [around]);

  const primary = themeConfig.primary_color || '#004ac6';

  const quickCategoryTabs = useMemo(() => resolveQuickCategoryTabs(categories), [categories]);

  const activeFilterCount = (priceMax < PRICE_SLIDER_MAX ? 1 : 0) + (areaBucket !== 'all' ? 1 : 0) + selectedAmenities.length
    + (petsOnly ? 1 : 0) + (roommateOnly ? 1 : 0) + (windowOnly ? 1 : 0);

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedLocation(null);
    setWardArea(null);
    setSearchParams(new URLSearchParams());
    setPriceMax(PRICE_SLIDER_MAX);
    setAreaBucket('all');
    setSelectedAmenities([]);
    setPetsOnly(false);
    setRoommateOnly(false);
    setWindowOnly(false);
    setSortBy('recommended');
  };

  return (
    <div className="min-h-screen bg-[#faf8ff] text-[#191b23] pb-16 sm:pb-0">
      <style>{`:root { --primary: ${primary}; } .no-scrollbar::-webkit-scrollbar { display: none; } .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }`}</style>

      <SearchHeader
        primaryColor={primary}
        categories={categories}
        activeCategory={selectedCategory}
        onCategory={chooseCategory}
        ward={wardArea}
        onWard={chooseWard}
      />

      <main>
        {/* The banner comes from the server: showing the fallback while waiting would flash another one first. */}
        <section className="relative z-[45] bg-[#0c1a3a]">
          <div className="absolute inset-0">
            {!loading && <img src={heroImage} alt="Discover rooms hero" className="h-full w-full object-cover" />}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0c1a3a]/80 to-transparent" />
          </div>
            <div className={`relative mx-auto flex h-[500px] max-w-[1280px] items-center px-4 md:px-8 w-full ${loading ? 'invisible' : ''}`}>
              {/* Remounted once loaded, so buttons start in the theme colour instead of fading into it. */}
              <div key={loading ? 'waiting' : 'ready'} className="max-w-2xl w-full">
                <h1 className="mb-6 text-[36px] font-bold leading-[44px] tracking-[-0.01em] text-white md:text-[48px] md:leading-[56px]">{heroTitle}</h1>
                <p className="mb-8 text-[16px] leading-7 text-white/80 md:text-[18px] md:leading-7">{heroSubtitle}</p>
                <div className="rounded-xl bg-white p-2 shadow-lg flex flex-col md:flex-row items-stretch md:items-center gap-2">
                  <div className="flex-1 flex items-center px-4 border-[#c3c6d7] md:border-r w-full">
                    <MapPin size={18} className="text-[#737686] mr-2 shrink-0" />
                    <LocationSelector
                      value={searchTerm}
                      onChange={(val) => {
                        setSearchTerm(val);
                        setSelectedLocation(null);
                      }}
                      onSelectLocation={(loc) => {
                        setSelectedLocation(loc);
                        setWardArea(null);
                        setSearchTerm(loc.district ? `${loc.district}, ${loc.province}` : loc.province);
                      }}
                    />
                  </div>
                  <div className="flex-1 flex items-center px-4 border-[#c3c6d7] md:border-r w-full">
                    <Banknote size={18} className="text-[#737686] mr-2 shrink-0" />
                    <input
                      type="number"
                      min="0"
                      max={PRICE_SLIDER_MAX / 1000000}
                      placeholder="Mức giá tối đa"
                      value={priceMax >= PRICE_SLIDER_MAX ? '' : Math.round(priceMax / 1000000)}
                      onChange={(e) => setPriceMax(e.target.value === '' ? PRICE_SLIDER_MAX : Number(e.target.value) * 1000000)}
                      className="w-full border-none bg-transparent p-0 py-3 text-[16px] outline-none placeholder:text-[#737686]"
                    />
                  </div>
                  <button onClick={() => document.getElementById('discover')?.scrollIntoView({ behavior: 'smooth' })} className="rounded-lg bg-[var(--primary)] px-8 py-3 text-[14px] font-bold text-white transition-all hover:opacity-95 w-full md:w-auto whitespace-nowrap">
                    Tìm kiếm ngay
                  </button>
                </div>
              </div>
            </div>
        </section>

        <div className="sticky top-16 z-40 bg-white border-b border-[#e2e8f0]">
          <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-4 flex items-center gap-4 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setIsFilterPanelOpen(prev => !prev)}
              aria-expanded={isFilterPanelOpen}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-bold shrink-0 transition-colors ${isFilterPanelOpen ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-[var(--primary)] bg-[var(--primary)]/5 text-[var(--primary)] hover:bg-[var(--primary)]/10'}`}
            >
              <SlidersHorizontal size={15} /> Tất cả bộ lọc
              {activeFilterCount > 0 && (
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${isFilterPanelOpen ? 'bg-white text-[var(--primary)]' : 'bg-[var(--primary)] text-white'}`}>{activeFilterCount}</span>
              )}
            </button>
            {quickCategoryTabs.length > 0 && (
              <>
                <div className="h-6 w-px bg-[#c3c6d7] shrink-0" />
                {quickCategoryTabs.slice(0, 4).map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => chooseCategory(cat.id)}
                    className={`rounded-full border px-4 py-2 text-[13px] font-semibold shrink-0 transition-colors ${selectedCategory === cat.id ? 'border-[var(--primary)] text-[var(--primary)] bg-[var(--primary)]/5' : 'border-[#c3c6d7] text-[#191b23] hover:border-[var(--primary)]'}`}
                  >
                    {cat.name}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>

        <section id="discover" className="scroll-mt-52 mx-auto max-w-[1280px] px-4 py-12 md:px-8 md:py-16 pb-28 md:pb-16">
          {isFilterPanelOpen && (
            <div className="mb-8">
              <InlineFilterPanel
                priceMax={priceMax}
                setPriceMax={setPriceMax}
                areaBucket={areaBucket}
                setAreaBucket={setAreaBucket}
                selectedAmenities={selectedAmenities}
                toggleAmenity={toggleAmenity}
                petsOnly={petsOnly}
                setPetsOnly={setPetsOnly}
                roommateOnly={roommateOnly}
                setRoommateOnly={setRoommateOnly}
                windowOnly={windowOnly}
                setWindowOnly={setWindowOnly}
                onReset={resetFilters}
              />
            </div>
          )}

          <div className="flex flex-col gap-6 lg:flex-row">
            <main className="min-w-0 flex-1">
              <div className="mb-4 flex items-center gap-2">
                <span className="text-[14px] text-[#737686] whitespace-nowrap">Sắp xếp:</span>
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="border-none bg-transparent p-0 text-[14px] font-bold text-[#191b23] outline-none cursor-pointer">
                  <option value="recommended">{wardArea ? 'Gần phường đã chọn' : 'Đề xuất'}</option>
                  <option value="newest">Mới nhất</option>
                  <option value="price_asc">Giá thấp đến cao</option>
                  <option value="price_desc">Giá cao đến thấp</option>
                </select>
                <span className="ml-auto text-[13px] font-medium text-[#737686] whitespace-nowrap">{filtered.length} kết quả</span>
              </div>

              {wardArea && (
                <p className="mb-4 rounded-lg bg-[#f3f3fe] px-4 py-2.5 text-[13px] text-[#434655]">
                  {wardArea.center
                    ? `Đang tìm quanh ${wardArea.ward}, ${wardArea.province}.`
                    : `Chưa định vị được ${wardArea.ward} nên đang lọc theo ${wardArea.province}.`}
                  <button type="button" onClick={() => setWardArea(null)} className="ml-2 font-semibold text-[var(--primary)] underline">Xem tất cả khu vực</button>
                </p>
              )}

              {loading ? (
                <div className="flex items-center justify-center py-24"><div className="h-10 w-10 animate-spin rounded-full border-2 border-[var(--primary)] border-t-transparent" /></div>
              ) : visibleListings.length > 0 ? (
                <>
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {visibleListings.map(item => (
                      <ListingCard
                        key={item.listing_id}
                        item={item}
                        ward={wardArea?.ward}
                        saved={savedIds.map(Number).includes(Number(item.listing_id))}
                        onToggleSave={!canSaveListings(user) ? undefined : async (listingId) => {
                          if (!user) {
                            toast.error('Vui lòng đăng nhập để lưu tin');
                            navigate('/login', { state: { from: location } });
                            return;
                          }
                          try {
                            await dispatch(toggleSaveListing(listingId)).unwrap();
                          } catch {
                            toast.error('Có lỗi xảy ra');
                          }
                        }}
                      />
                    ))}
                  </div>

                  {totalPages > 1 && (
                    <div className="mt-8 flex items-center justify-center gap-2">
                      <button aria-label="Trang trước" disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)} className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#e2e8f0] text-[#737686] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-40">
                        <ChevronLeft size={18} />
                      </button>
                      {Array.from({ length: totalPages }).map((_, index) => {
                        const page = index + 1;
                        if (totalPages > 7 && page !== 1 && page !== totalPages && Math.abs(page - currentPage) > 2) {
                          if (page === 2 || page === totalPages - 1) return <span key={page} className="flex h-10 w-10 items-center justify-center text-[#737686]">…</span>;
                          return null;
                        }
                        return (
                          <button
                            key={page}
                            aria-current={currentPage === page ? 'page' : undefined}
                            onClick={() => setCurrentPage(page)}
                            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border text-[14px] font-bold transition-colors ${currentPage === page ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-[#e2e8f0] text-[#191b23] hover:border-[var(--primary)] hover:text-[var(--primary)]'}`}
                          >
                            {page}
                          </button>
                        );
                      })}
                      <button aria-label="Trang sau" disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)} className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#e2e8f0] text-[#191b23] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-40">
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-[14px] border border-dashed border-[#c3c6d7] bg-white p-12 text-center">
                  <p className="mb-2 text-[18px] font-semibold text-[#191b23]">Không tìm thấy phòng phù hợp</p>
                  <p className="text-[14px] text-[#737686]">{wardArea && !around.length ? `Chưa có tin nào quanh ${wardArea.ward}. Hãy chọn phường khác hoặc xóa bộ lọc.` : 'Thử xóa bộ lọc hoặc thay đổi từ khóa tìm kiếm.'}</p>
                  <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
                    <button onClick={resetFilters} className="rounded-[8px] bg-[var(--primary)] px-5 py-3 text-[14px] font-semibold text-white">Xóa bộ lọc</button>
                    {canSaveListings(user) && (
                      <Link to={`${getRoleBasePath(user?.role)}/saved`} className="rounded-[8px] border border-[#e2e8f0] px-5 py-3 text-[14px] font-semibold text-[#191b23] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]">Tin đã lưu</Link>
                    )}
                    <Link to={`${getRoleBasePath(user?.role)}/bookings`} className="rounded-[8px] border border-[#e2e8f0] px-5 py-3 text-[14px] font-semibold text-[#191b23] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]">Lịch hẹn</Link>
                  </div>
                </div>
              )}
            </main>

            <aside className="w-full shrink-0 space-y-6 lg:w-[300px] xl:w-[320px]">
              {featuredListings.length > 0 && (
                <div className="rounded-card border border-[#e2e8f0] bg-white p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-[18px] font-bold text-[#191b23]">
                      <Flame size={20} className="text-[var(--primary)]" /> Tin nổi bật
                    </h3>
                    <button type="button" onClick={() => document.getElementById('discover')?.scrollIntoView({ behavior: 'smooth' })} className="text-[13px] font-medium text-[var(--primary)] hover:underline">
                      Xem tất cả
                    </button>
                  </div>
                  <div className="space-y-0">
                    {featuredListings.map((item, index) => {
                      const images = splitImages(item.images);
                      const cover = images[0] || defaultHeroImage;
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
              )}

              <div className="rounded-card border border-[#e2e8f0] bg-white p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-[18px] font-bold text-[#191b23]">
                    <Clock3 size={20} className="text-[var(--primary)]" /> Tin mới đăng
                  </h3>
                  <button type="button" onClick={() => { setSortBy('newest'); document.getElementById('discover')?.scrollIntoView({ behavior: 'smooth' }); }} className="text-[13px] font-medium text-[var(--primary)] hover:underline">
                    Mới nhất
                  </button>
                </div>
                {newestListings.length > 0 ? (
                  <div className="space-y-0">
                    {newestListings.map((item, index) => {
                      const label = timeAgo(item.created_at, now);
                      const isBrandNew = label === 'Vừa xong';
                      return (
                        <Link
                          key={item.listing_id}
                          to={`/guest/room/${item.room_id}`}
                          className={`group block ${index > 0 ? 'border-t border-[#e2e8f0]/60 pt-3 mt-3' : ''}`}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${isBrandNew ? 'bg-emerald-50 text-emerald-600' : 'bg-[#ededf9] text-[#434655]'}`}>
                              {label}
                            </span>
                            <span className="text-[var(--primary)] font-bold text-[14px] shrink-0">{formatPriceCompact(item.rent_price)}/tháng</span>
                          </div>
                          <h4 className="text-[14px] font-semibold text-[#191b23] truncate transition-colors group-hover:text-[var(--primary)]">{item.title}</h4>
                          <p className="text-[#737686] text-[12px] truncate">{item.building_name || item.address || 'Đang cập nhật'}</p>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-6 text-center text-[14px] text-[#737686]">Không có tin mới nào.</div>
                )}
              </div>
            </aside>
          </div>
        </section>

        <section id="commitments" className="mt-16 border-t border-[#e2e8f0] bg-[#ededf9] py-16">
          <div className="mx-auto max-w-[1280px] px-4 md:px-8">
            <div className="mb-12 text-center">
              <h2 className="text-[30px] font-semibold leading-[38px] text-[#191b23]">Cam kết dịch vụ từ PropTech</h2>
              <p className="mx-auto mt-3 max-w-xl text-[16px] leading-6 text-[#737686]">Chúng tôi mang lại sự an tâm tuyệt đối cho khách thuê với những quy chuẩn khắt khe nhất.</p>
            </div>
            <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
              {COMMITMENTS.map(({ icon: Icon, title, desc }) => (
                <div key={title} className="rounded-card border border-[#e2e8f0] bg-white p-8 text-center">
                  <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)]"><Icon size={28} /></div>
                  <h3 className="mb-3 text-[18px] font-semibold text-[#191b23]">{title}</h3>
                  <p className="text-[14px] text-[#737686]">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />

      {/* Mobile bottom nav — kept visible here since this page (and the shared
          TenantSiteNavbar header) hides Tin đã lưu/Tin nhắn/Lịch hẹn below sm. */}
      <nav className={`fixed bottom-0 left-0 right-0 z-40 items-center justify-around border-t border-[#e2e8f0] bg-white px-2 py-2.5 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] sm:hidden ${!user || user.role === 'guest' || user.role === 'tenant' ? 'flex' : 'hidden'}`}>
        {(user?.role === 'tenant' ? tenantBottomNavItems : guestBottomNavItems).map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          return (
            <Link
              key={item.label}
              to={item.path}
              className={`flex flex-col items-center gap-0.5 px-2 transition-all duration-200 ${isActive ? 'text-[var(--primary)]' : 'text-[#9ba3b4]'}`}
            >
              <div className={`${isActive ? 'rounded-xl bg-[var(--primary)]/10 p-2' : 'p-2'} transition-all`}>
                <Icon size={20} />
              </div>
              <span className="text-[8px] font-black uppercase tracking-widest">{item.label}</span>
              {item.badge > 0 && (
                <span className="absolute -mt-6 ml-4 min-w-4 rounded-full bg-[#ba1a1a] px-1 text-[9px] font-black leading-tight text-white">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

    </div>
  );
};

export default DiscoverRooms;
