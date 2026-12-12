import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  Building2,
  Calendar,
  ChevronDown,
  ChevronLeft,
  Copy,
  Eye,
  Loader,
  Megaphone,
  Pencil,
  Plus,
  RotateCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import listingService from '../../services/listingService';
import propertyService from '../../services/propertyService';
import monetizationService from '../../services/monetizationService';
import reportService from '../../services/reportService';
import notificationService from '../../services/notificationService';
import PromoteModal from '../../components/landlord/PromoteModal';
import CreateListingModal from '../../components/landlord/CreateListingModal';
import { Spinner } from '../../components/ui/Loading';

const Avatar = ({ src, size }) => (
  src ? (
    <img src={src} alt="" className="shrink-0 rounded-full border object-cover" style={{ width: size, height: size, borderColor: '#c3c6d7' }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-full border" style={{ width: size, height: size, borderColor: '#c3c6d7', backgroundColor: '#f3f3fe', color: '#2563eb' }}>
      <UserRound size={Math.round(size * 0.55)} />
    </span>
  )
);

const TopAppBar = ({ unreadCount, user }) => (
  <header
    className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between px-4 md:px-6 z-30 border-b"
    style={{ backgroundColor: '#faf8ff', borderColor: '#c3c6d7' }}
  >
    <h1 className="text-[24px] leading-8 font-semibold tracking-tight" style={{ color: '#191b23' }}>Quản lý Tin đăng</h1>
    <div className="flex items-center gap-3">
      <Link to="/landlord/notifications" className="flex h-10 w-10 items-center justify-center rounded-lg transition-all hover:bg-[#f3f3fe] relative" title="Thông báo">
        <Bell style={{ color: '#434655', width: 22, height: 22 }} />
        {unreadCount > 0 && <span className="absolute top-2 right-2 h-2 w-2 rounded-full" style={{ backgroundColor: '#ba1a1a' }} />}
      </Link>
      <div className="h-6 w-px mx-1" style={{ backgroundColor: '#c3c6d7' }} />
      <div className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2">
        <Avatar src={user?.avatar_url} size={36} />
        <div className="hidden text-left sm:block">
          <p className="text-[14px] font-medium leading-tight" style={{ color: '#191b23' }}>{user?.full_name || user?.fullName || 'Chủ nhà'}</p>
          <p className="text-[12px] font-normal" style={{ color: '#434655' }}>Chủ nhà</p>
        </div>
      </div>
    </div>
  </header>
);

const MultiColorProgress = ({ values }) => {
  const total = values.reduce((a, b) => a + b, 0);
  if (total === 0) return <div className="h-2 w-full rounded-full bg-gray-100" />;
  const colors = ['#22c55e', '#f59e0b', '#ef4444'];
  return <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-gray-100">{values.map((val, i) => <div key={i} className="h-full" style={{ width: `${(val / total) * 100}%`, backgroundColor: colors[i] }} />)}</div>;
};

const Star3D = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className="drop-shadow-sm">
    <defs><linearGradient id="starGradient" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#fcd34d" /><stop offset="100%" stopColor="#f59e0b" /></linearGradient></defs>
    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="url(#starGradient)" stroke="#d97706" strokeWidth="1" />
  </svg>
);

const DropdownFilter = ({ label, value, options, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);
  useEffect(() => {
    const handleClickOutside = (e) => { if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setIsOpen(false); };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  return (
    <div className="relative" ref={dropdownRef}>
      <button onClick={() => setIsOpen(!isOpen)} className="flex items-center gap-2 rounded-lg border border-[#e2e8f0] bg-white px-3 py-2 text-sm font-medium text-[#191b23] transition-colors hover:border-[#cbd5e1]">
        <span className={value ? 'text-[#191b23]' : 'text-[#737686]'}>{value || label}</span>
        <ChevronDown size={14} className={`text-[#737686] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {isOpen && <div className="absolute left-0 top-full z-50 mt-1 w-48 rounded-lg border border-[#e2e8f0] bg-white py-1 shadow-xl"><button onClick={() => { onChange(''); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm text-[#737686] transition-colors hover:bg-gray-50">Tất cả</button>{options.map(opt => <button key={opt.value} onClick={() => { onChange(opt.value); setIsOpen(false); }} className={`w-full px-4 py-2 text-left text-sm transition-colors hover:bg-gray-50 ${value === opt.value ? 'bg-[#f0fdf9] font-medium text-[#1e40af]' : 'text-[#191b23]'}`}>{opt.label}</button>)}</div>}
    </div>
  );
};

const RenewalModal = ({ isOpen, onClose, listing, onConfirm, plans = [], walletBalance = 0, loadingPlans = false }) => {
  const [plan, setPlan] = useState('standard');
  const [days, setDays] = useState(30);
  const [step, setStep] = useState('choose');

  if (!isOpen || !listing) return null;

  const planOptions = plans.length > 0 ? plans : [{ id: 'standard', label: 'Gia hạn thường', desc: 'Kéo dài thời hạn hiển thị', price_per_day: 10000, icon: 'RotateCw' }];
  const selectedPlan = planOptions.find(p => p.id === plan) || planOptions[0];
  const isPackagePlan = selectedPlan?.id?.startsWith('package_');
  const effectiveDays = isPackagePlan ? Number(selectedPlan.duration_days || 30) : days;
  const total = isPackagePlan ? Number(selectedPlan.price || 0) : Number(selectedPlan?.price_per_day || 0) * days;
  const now = new Date();
  const currentEnd = listing.expires_at && new Date(listing.expires_at) > now ? new Date(listing.expires_at) : now;
  const newEnd = new Date(currentEnd);
  newEnd.setDate(newEnd.getDate() + effectiveDays);
  const formatMoney = (n) => new Intl.NumberFormat('vi-VN').format(Number(n || 0));

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-md">
      <div className="w-full max-w-4xl overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_rgba(15,23,42,0.35)]">
        <div className="border-b border-slate-200 bg-gradient-to-r from-[#004ac6] via-[#1e40af] to-[#3aa882] px-6 py-5 text-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/75">Gia hạn tin đăng</p>
              <h3 className="mt-1 text-2xl font-bold leading-tight">{step === 'choose' ? 'Chọn gói gia hạn' : 'Xác nhận thanh toán'}</h3>
              <p className="mt-1 text-sm text-white/80">Chỉ kéo dài thời hạn hiển thị của tin. Muốn nổi bật/đặt banner, dùng mục "Quảng cáo".</p>
            </div>
            <button onClick={onClose} className="rounded-full border border-white/20 bg-white/10 p-2.5 text-white transition-colors hover:bg-white/20"><X size={18} /></button>
          </div>
        </div>

        {step === 'choose' ? (
          <div className="space-y-5 p-6">
            <div className="grid gap-4 md:grid-cols-[1.3fr_0.7fr]">
              <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
                <label className="mb-3 block text-sm font-semibold text-slate-900">Chọn gói {loadingPlans && <span className="text-xs font-normal text-slate-400">(Đang tải...)</span>}</label>
                <select
                  value={plan}
                  onChange={(e) => setPlan(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 outline-none transition-colors focus:border-[#004ac6]"
                >
                  {planOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id?.startsWith('package_')
                        ? `${p.label} — ${p.duration_days} ngày — ${formatMoney(p.price)}đ`
                        : `${p.label} — ${formatMoney(p.price_per_day)}đ/ngày`}
                    </option>
                  ))}
                </select>
                <div className="mt-3 rounded-2xl bg-white p-4 text-sm text-slate-600">
                  <p className="font-semibold text-slate-900">{selectedPlan?.label}</p>
                  <p className="mt-1">{selectedPlan?.desc}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    {isPackagePlan
                      ? <>Thời hạn: <strong>{selectedPlan.duration_days} ngày</strong> · Giá trọn gói: <strong>{formatMoney(selectedPlan.price)} đ</strong></>
                      : <>Giá/ngày: <strong>{formatMoney(selectedPlan?.price_per_day)} đ</strong></>}
                  </p>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
                <label className="mb-3 block text-sm font-semibold text-slate-900">Số ngày</label>
                {isPackagePlan ? (
                  <div className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-500">
                    Cố định {selectedPlan.duration_days} ngày theo gói
                  </div>
                ) : (
                  <select
                    value={days}
                    onChange={(e) => setDays(Number(e.target.value))}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 outline-none transition-colors focus:border-[#004ac6]"
                  >
                    {[7, 15, 30, 60].map((d) => <option key={d} value={d}>{d} ngày</option>)}
                  </select>
                )}
                <div className="mt-3 rounded-2xl bg-white p-4 text-sm text-slate-600">
                  <p><strong>Hiện tại:</strong> {currentEnd.toLocaleString('vi-VN')}</p>
                  <p className="mt-1"><strong>Mới:</strong> {newEnd.toLocaleString('vi-VN')}</p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Tin đăng</p>
                <p className="mt-2 text-base font-semibold text-slate-900">{listing.title}</p>
                <p className="mt-1 text-sm text-slate-500">{listing.building_name} · {listing.room_number}</p>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Tổng tiền</p>
                <div className="mt-3 space-y-2 text-sm text-slate-700">
                  {isPackagePlan ? (
                    <div className="flex justify-between"><span>Giá trọn gói</span><strong>{formatMoney(total)} đ</strong></div>
                  ) : (
                    <div className="flex justify-between"><span>Tiền theo ngày</span><strong>{formatMoney(total)} đ</strong></div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-base"><span>Tổng cộng</span><strong className="text-[#004ac6]">{formatMoney(total)} đ</strong></div>
                  <div className="flex justify-between rounded-2xl bg-slate-50 px-3 py-2"><span className="text-slate-500">Số dư ví</span><strong className={walletBalance >= total ? 'text-emerald-600' : 'text-red-500'}>{formatMoney(walletBalance)} đ</strong></div>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button onClick={onClose} className="rounded-2xl border border-[#e2e8f0] px-5 py-3 font-semibold text-[#334155] transition-colors hover:bg-slate-50">Hủy</button>
              <button onClick={() => setStep('confirm')} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#004ac6] px-5 py-3 font-semibold text-white shadow-lg shadow-[#004ac6]/15 transition-all hover:translate-y-[-1px] hover:bg-[#0d5e49]"><BadgeCheck size={16} /> Tiếp tục xác nhận</button>
            </div>
          </div>
        ) : (
          <div className="space-y-5 p-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Thông tin xác nhận</p>
                <div className="mt-4 space-y-3 text-sm text-slate-700">
                  <div className="flex justify-between gap-4"><span className="text-slate-500">Tin</span><strong className="text-right text-slate-900">{listing.title}</strong></div>
                  <div className="flex justify-between gap-4"><span className="text-slate-500">Gói</span><strong className="text-right text-slate-900">{selectedPlan?.label || 'Gói gia hạn'}</strong></div>
                  <div className="flex justify-between gap-4"><span className="text-slate-500">Số ngày</span><strong className="text-slate-900">{effectiveDays} ngày</strong></div>
                  <div className="flex justify-between gap-4"><span className="text-slate-500">Bắt đầu</span><strong className="text-right text-slate-900">{currentEnd.toLocaleString('vi-VN')}</strong></div>
                  <div className="flex justify-between gap-4"><span className="text-slate-500">Hết hạn mới</span><strong className="text-right text-slate-900">{newEnd.toLocaleString('vi-VN')}</strong></div>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Thanh toán</p>
                <div className="mt-4 space-y-3 text-sm text-slate-700">
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-base"><span>Tổng cộng</span><strong className="text-[#004ac6]">{formatMoney(total)} đ</strong></div>
                  <div className="flex justify-between rounded-2xl bg-slate-50 px-3 py-2"><span className="text-slate-500">Số dư ví hiện tại</span><strong className={walletBalance >= total ? 'text-emerald-600' : 'text-red-500'}>{formatMoney(walletBalance)} đ</strong></div>
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">Sau khi xác nhận, hệ thống mới trừ ví và cộng thêm thời hạn hiển thị cho tin.</div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3"><button onClick={() => setStep('choose')} className="rounded-2xl border border-[#e2e8f0] px-5 py-3 font-semibold text-[#334155] transition-colors hover:bg-slate-50">Quay lại</button><button onClick={() => onConfirm({ plan, days: effectiveDays, total })} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-700 px-5 py-3 font-semibold text-white shadow-lg shadow-blue-700/15 transition-all hover:translate-y-[-1px] hover:bg-blue-800"><RotateCw size={16} /> Xác nhận & Thanh toán</button></div>
          </div>
        )}
      </div>
    </div>
  );
};

const DisputeModal = ({ isOpen, onClose, listing, onConfirm }) => {
  const [explanation, setExplanation] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [proofs, setProofs] = useState([]);

  if (!isOpen || !listing) return null;

  const handleAddProof = () => {
    if (proofUrl.trim()) {
      setProofs([...proofs, proofUrl.trim()]);
      setProofUrl('');
    }
  };

  const handleAddSampleProof = () => {
    setProofs([...proofs, 'https://images.unsplash.com/photo-1554415707-6e8cfc93fe23?w=600&auto=format&fit=crop']);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!explanation.trim()) {
      toast.error('Vui lòng nhập nội dung giải trình');
      return;
    }
    onConfirm({ explanation, proofImages: proofs });
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-[24px] bg-white shadow-2xl animate-in zoom-in duration-200">
        <div className="border-b border-red-100 bg-gradient-to-r from-red-600 to-rose-500 px-6 py-5 text-white">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xl font-bold">Khiếu nại tin đăng</h3>
              <p className="mt-0.5 text-xs text-white/80">Yêu cầu khôi phục hiển thị cho tin trọ bị khóa/ẩn</p>
            </div>
            <button type="button" onClick={onClose} className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"><X size={16} /></button>
          </div>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Tin đăng bị khiếu nại</p>
            <p className="text-sm font-bold text-slate-800 mt-1">{listing.title}</p>
            <p className="text-xs text-slate-500">{listing.building_name} · Phòng {listing.room_number}</p>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Nội dung giải trình</label>
            <textarea
              required
              rows="4"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Nhập lý do chi tiết, đối chất phản ánh sai sự thật và cam kết thông tin chính xác..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-red-500 outline-none placeholder:text-gray-400 text-slate-800 font-semibold"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Hình ảnh bằng chứng (Hợp đồng, Ảnh thực tế...)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                placeholder="Dán URL hình ảnh minh chứng"
                className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-red-500 outline-none text-slate-800"
              />
              <button
                type="button"
                onClick={handleAddProof}
                className="px-4 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition-all"
              >
                Thêm
              </button>
            </div>
            
            <div className="flex flex-wrap gap-2 pt-1">
              {proofs.map((url, i) => (
                <div key={i} className="relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                  <img src={url} alt="Proof" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setProofs(proofs.filter((_, idx) => idx !== i))}
                    className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full p-0.5 hover:bg-red-700"
                  >
                    <X size={8} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={handleAddSampleProof}
                className="w-16 h-16 rounded-lg border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 hover:text-slate-600 hover:border-slate-400 transition-colors"
                title="Thêm mẫu thử nhanh"
              >
                <Plus size={16} />
                <span className="text-[8px] font-bold mt-1">Ảnh mẫu</span>
              </button>
            </div>
          </div>

          <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="rounded-xl bg-red-600 hover:bg-red-700 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-red-600/15"
            >
              Gửi khiếu nại
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const Listings = () => {
  const navigate = useNavigate();
  const { token, user } = useSelector((state) => state.auth);
  const [listings, setListings] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [buildingFilter, setBuildingFilter] = useState('');
  const [page, setPage] = useState(1);
  const [isSelectRoomOpen, setIsSelectRoomOpen] = useState(false);
  const [availableRooms, setAvailableRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [selectedListingToPromote, setSelectedListingToPromote] = useState(null);
  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState(false);
  const [renewingListing, setRenewingListing] = useState(null);
  const [showRenewalModal, setShowRenewalModal] = useState(false);
  const [selectedRenewListing, setSelectedRenewListing] = useState(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [renewalPlans, setRenewalPlans] = useState([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [selectedDisputeListing, setSelectedDisputeListing] = useState(null);
  const [duplicateSource, setDuplicateSource] = useState(null);
  const [createListingRoom, setCreateListingRoom] = useState(null);

  const handleOpenDispute = (item) => {
    setSelectedDisputeListing(item);
    setShowDisputeModal(true);
  };

  const handleConfirmDispute = async ({ explanation, proofImages }) => {
    try {
      await reportService.submitDispute({
        listingId: selectedDisputeListing.listing_id,
        explanation,
        proofImages
      });
      toast.success('Gửi khiếu nại thành công! Vui lòng chờ ban quản trị duyệt.');
      setShowDisputeModal(false);
      setSelectedDisputeListing(null);
      await fetchListings();
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Không thể gửi khiếu nại.');
    }
  };

  const normalizeImages = (images) => {
    if (Array.isArray(images)) return images.filter(Boolean);
    if (typeof images !== 'string' || !images.trim()) return [];
    try {
      const parsed = JSON.parse(images);
      return Array.isArray(parsed) ? parsed.filter(Boolean) : [images];
    } catch {
      return images.split(',').map((image) => image.trim()).filter(Boolean);
    }
  };

  const getImageUrl = (image) => {
    if (!image) return '';
    if (/^(https?:|data:|blob:)/i.test(image)) return image;
    return image.startsWith('/') ? image : `/${image}`;
  };

  const getEffectiveStatus = (listing) => {
    if (listing.status === 'hidden' || listing.status === 'locked') return listing.status;
    if (listing.expires_at && new Date(listing.expires_at) <= new Date()) return 'expired';
    return listing.status;
  };

  const fetchListings = async () => {
    try {
      const response = await listingService.getLandlordListings();
      const rows = Array.isArray(response) ? response : [];
      setListings(rows.map((listing) => ({
        ...listing,
        images: normalizeImages(listing.images),
        effective_status: getEffectiveStatus(listing),
      })));
    } catch (err) {
      console.error(err);
      setListings([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchAvailableRooms = async () => {
    try { setRoomsLoading(true); setAvailableRooms(Array.isArray(await propertyService.getAvailableRoomsAll()) ? await propertyService.getAvailableRoomsAll() : []); }
    catch (err) { console.error(err); setAvailableRooms([]); }
    finally { setRoomsLoading(false); }
  };

  useEffect(() => { fetchListings(); }, []);
  useEffect(() => {
    notificationService.getNotifications()
      .then((list) => setUnreadCount((list || []).filter((n) => !n.is_read).length))
      .catch(() => {});
  }, []);
  useEffect(() => { if (isSelectRoomOpen) fetchAvailableRooms(); }, [isSelectRoomOpen]);
  useEffect(() => {
    const loadRenewalData = async () => {
      try {
        setPlansLoading(true);
        // Chỉ gia hạn thời hạn hiển thị của tin đăng (gói thường + gói tin đăng).
        // Dịch vụ VIP/banner là quảng cáo, mua riêng ở trang "Quảng cáo" (AdCampaigns.jsx).
        const [packages, wallet, standardPrice] = await Promise.all([
          monetizationService.getPackages(token),
          monetizationService.getWalletInfo(token),
          monetizationService.getStandardRenewalPrice(token),
        ]);
        const standardPricePerDay = Number(standardPrice?.pricePerDay || 10000);
        const normalizedPackages = Array.isArray(packages) ? packages.filter((p) => p.is_active).map((p) => ({
          id: p.package_id ? `package_${p.package_id}` : p.id,
          label: p.name || p.label || 'Gói gia hạn',
          desc: p.description || 'Gia hạn hiển thị tiêu chuẩn',
          price: Number(p.price || 0),
          duration_days: Number(p.duration_days || 30),
          icon: 'RotateCw',
        })) : [];
        const merged = [
          { id: 'standard', label: 'Gia hạn thường', desc: 'Kéo dài thời hạn hiển thị', price_per_day: standardPricePerDay, icon: 'RotateCw' },
          ...normalizedPackages,
        ];
        setRenewalPlans(merged);
        setWalletBalance(Number(wallet?.balance || 0));
      } catch (err) {
        console.error(err);
        setRenewalPlans([
          { id: 'standard', label: 'Gia hạn thường', desc: 'Kéo dài thời hạn hiển thị', price_per_day: 10000, icon: 'RotateCw' },
        ]);
      } finally {
        setPlansLoading(false);
      }
    };
    loadRenewalData();
  }, [token]);

  const stats = useMemo(() => {
    const totalListings = listings.length;
    const activeListings = listings.filter(l => getEffectiveStatus(l) === 'active').length;
    const totalBookings = listings.reduce((acc, curr) => acc + (curr.booking_count || 0), 0);
    const totalConfirmed = listings.reduce((acc, curr) => acc + (curr.confirmed_count || 0), 0);
    const totalViews = listings.reduce((acc, curr) => acc + (curr.views || 0), 0);
    const conversionRate = totalViews > 0 ? parseFloat(((totalBookings / totalViews) * 100).toFixed(1)) : 0;
    return { totalListings, activeListings, totalBookings, totalConfirmed, totalViews, conversionRate };
  }, [listings]);

  const PAGE_SIZE = 10;
  const filteredListings = useMemo(() => listings.filter(l => {
    const matchSearch = (l.title?.toLowerCase() || '').includes(searchTerm.toLowerCase()) || (l.building_name?.toLowerCase() || '').includes(searchTerm.toLowerCase());
    const matchStatus = !statusFilter || getEffectiveStatus(l) === statusFilter;
    const matchBuilding = !buildingFilter || l.building_name === buildingFilter;
    return matchSearch && matchStatus && matchBuilding;
  }), [listings, searchTerm, statusFilter, buildingFilter]);

  useEffect(() => { setPage(1); }, [searchTerm, statusFilter, buildingFilter]);
  const totalPages = Math.max(1, Math.ceil(filteredListings.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedListings = filteredListings.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const buildings = useMemo(() => [...new Set(listings.map(l => l.building_name))].filter(Boolean).map(b => ({ value: b, label: b })), [listings]);

  const getDaysRemaining = (expiresAt) => !expiresAt ? 0 : Math.max(0, Math.ceil((new Date(expiresAt) - new Date()) / (1000 * 60 * 60 * 24)));
  const handleEdit = (item) => navigate(`/landlord/properties/${item.building_id || 1}/rooms/${item.room_id || 1}/edit-listing`);
  const handleDuplicate = (item) => { setDuplicateSource(item); setIsSelectRoomOpen(true); };
  const handleDelete = async (item) => {
    if (!confirm(`Xóa tin "${item.title}"? Tin sẽ bị đóng và ẩn khỏi trang tìm phòng, lịch sử vẫn được giữ lại.`)) return;
    try {
      await listingService.deleteListing(item.listing_id);
      setListings((prev) => prev.filter((l) => l.listing_id !== item.listing_id));
      toast.success('Đã đóng tin đăng');
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Không thể xóa tin đăng');
    }
  };
  const handleRoomSelect = async (room) => {
    if (!duplicateSource) {
      setIsSelectRoomOpen(false);
      setCreateListingRoom(room);
      return;
    }
    try {
      await listingService.createListing({
        room_id: room.room_id,
        title: `${duplicateSource.title} - Phòng ${room.room_number}`,
        description: duplicateSource.description,
        category_id: duplicateSource.category_id || null,
        rent_price: Number(duplicateSource.rent_price || room.base_price || 0),
        deposit_amount: Number(duplicateSource.deposit_amount || 0),
        electricity_price: Number(duplicateSource.electricity_price || 0),
        water_price: Number(duplicateSource.water_price || 0),
        service_price: Number(duplicateSource.service_price || 0),
        amenities: duplicateSource.amenities || {},
      });
      toast.success(`Đã sao chép tin sang phòng ${room.room_number}`);
      setIsSelectRoomOpen(false);
      setDuplicateSource(null);
      await fetchListings();
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Không thể sao chép tin đăng');
    }
  };

  const handleOpenRenew = async (item) => {
    setSelectedRenewListing(item);
    setShowRenewalModal(true);
  };

  const handleConfirmRenew = async ({ plan, days, total }) => {
    try {
      setRenewingListing(selectedRenewListing.listing_id);
      const { balance } = await monetizationService.getWalletInfo(token);
      if (Number(balance || 0) < Number(total || 0)) {
        toast.error('Số dư ví không đủ để gia hạn tin này');
        return;
      }
      const isPackage = String(plan || '').startsWith('package_');
      await monetizationService.processPayment({
        listingId: selectedRenewListing.listing_id,
        paymentType: isPackage ? 'package' : 'listing_renewal',
        referenceId: isPackage ? plan : selectedRenewListing.listing_id,
        amount: total,
        paymentMethod: 'wallet',
        durationDays: days,
      }, token);
      toast.success(isPackage ? 'Đã nâng cấp gói tin đăng thành công' : `Đã gia hạn tin thêm ${days} ngày`);
      setShowRenewalModal(false);
      setSelectedRenewListing(null);
      await fetchListings();
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Không thể gia hạn nhanh');
    } finally {
      setRenewingListing(null);
    }
  };

  if (loading) return <div className="flex min-h-[400px] items-center justify-center"><Spinner size="lg" /></div>;

  const statusCounts = {
    all: listings.length,
    active: listings.filter((l) => getEffectiveStatus(l) === 'active').length,
    paused: listings.filter((l) => getEffectiveStatus(l) === 'paused').length,
    expired: listings.filter((l) => getEffectiveStatus(l) === 'expired').length,
  };

  return (
    <div className="min-h-screen bg-[#faf8ff] pb-20 font-['Be_Vietnam_Pro',sans-serif]">
      <TopAppBar unreadCount={unreadCount} user={user} />
      <div className="mx-auto max-w-[1400px] px-4 pt-[104px] md:px-6 md:pt-20">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-wider text-[#737686]">Quảng cáo</p>
            <h2 className="text-[24px] font-semibold leading-8 text-[#191b23]">Tin đăng của tôi</h2>
          </div>
          <button onClick={() => { setDuplicateSource(null); setIsSelectRoomOpen(true); }} className="flex items-center gap-2 rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white transition-all hover:opacity-90"><Plus size={16} /> Thêm tin đăng mới</button>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="rounded-[14px] border border-[#c3c6d7] bg-white p-4"><div className="flex items-start justify-between"><span className="text-sm font-semibold text-[#434655]">Tổng tin</span><div className="rounded-lg bg-[#f3f3fe] p-2"><Building2 size={18} className="text-[#004ac6]" /></div></div><p className="mt-2 text-[24px] font-semibold text-[#191b23]">{stats.totalListings}</p><p className="text-[11.5px] text-[#737686]">Đang quản lý</p></div>
          <div className="rounded-[14px] border border-[#c3c6d7] bg-white p-4"><div className="flex items-start justify-between"><span className="text-sm font-semibold text-[#434655]">Hoạt động</span><div className="rounded-lg bg-[#eff4ff] p-2"><BadgeCheck size={18} className="text-[#004ac6]" /></div></div><p className="mt-2 text-[24px] font-semibold text-[#191b23]">{stats.activeListings}</p><p className="text-[11.5px] text-[#737686]">Đang hiển thị</p></div>
          <div className="rounded-[14px] border border-[#c3c6d7] bg-white p-4"><div className="flex items-start justify-between"><span className="text-sm font-semibold text-[#434655]">Lịch hẹn</span><div className="rounded-lg bg-[#eef2ff] p-2"><Calendar size={18} className="text-[#4f46e5]" /></div></div><p className="mt-2 text-[24px] font-semibold text-[#191b23]">{stats.totalBookings}</p><p className="text-[11.5px] text-[#737686]">{stats.totalConfirmed} đã xác nhận</p></div>
          <div className="rounded-[14px] border border-[#c3c6d7] bg-white p-4"><div className="flex items-start justify-between"><span className="text-sm font-semibold text-[#434655]">Lượt xem</span><div className="rounded-lg bg-[#fffbeb] p-2"><Eye size={18} className="text-[#f59e0b]" /></div></div><p className="mt-2 text-[24px] font-semibold text-[#191b23]">{stats.totalViews.toLocaleString()}</p><p className="text-[11.5px] text-[#737686]">Tỷ lệ chuyển đổi {stats.conversionRate}%</p></div>
        </div>

        <div className="mb-6 rounded-xl border border-[#c3c6d7] bg-white p-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2 overflow-x-auto">
            {[
              { value: '', label: 'Tất cả', count: statusCounts.all },
              { value: 'active', label: 'Hoạt động', count: statusCounts.active },
              { value: 'paused', label: 'Tạm dừng', count: statusCounts.paused },
              { value: 'expired', label: 'Hết hạn', count: statusCounts.expired },
            ].map((tab) => (
              <button
                key={tab.value || 'all'}
                onClick={() => setStatusFilter(tab.value)}
                className="shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition-colors"
                style={statusFilter === tab.value ? { backgroundColor: '#2563eb', color: '#ffffff' } : { color: '#434655' }}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737686]" />
              <input type="text" placeholder="Tìm kiếm tin đăng, tòa nhà..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-56 rounded-lg border border-[#c3c6d7] bg-white py-2 pl-9 pr-4 text-sm text-[#191b23] outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/20" />
            </div>
            <DropdownFilter label="Tất cả tòa nhà" value={buildingFilter} options={buildings} onChange={setBuildingFilter} />
          </div>
        </div>

          <div className="overflow-x-auto rounded-xl border border-[#c3c6d7] bg-white">
            <div className="min-w-[1180px]">
              <div className="grid grid-cols-[minmax(300px,2.3fr)_minmax(130px,1fr)_minmax(145px,1fr)_minmax(90px,.8fr)_minmax(90px,.8fr)_minmax(80px,.7fr)_minmax(125px,1fr)_minmax(145px,1.1fr)] items-center border-b border-[#c3c6d7] bg-[#fbfcfe] px-4 py-3">
                <div className="flex min-w-0 items-center gap-2"><Building2 size={14} className="shrink-0 text-[#9aa5b4]" /><span className="truncate text-[11px] font-semibold uppercase tracking-[0.05em] text-[#434655]">Tên tin đăng / Tòa nhà</span></div>
                <div className="min-w-0 px-3"><span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#434655]">Giá thuê/tháng</span></div>
                <div className="min-w-0 px-3"><span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#434655]">Thời hạn gói</span></div>
                <div className="min-w-0 px-3 text-center"><span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#434655]">Lượt xem</span></div>
                <div className="min-w-0 px-3 text-center"><span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#434655]">Lịch hẹn</span></div>
                <div className="min-w-0 px-3 text-center"><span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#434655]">Xác nhận</span></div>
                <div className="min-w-0 px-3 text-center"><span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#434655]">Trạng thái</span></div>
                <div className="min-w-0 px-3 text-right"><span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#434655]">Hành động</span></div>
              </div>
          <div className="divide-y divide-[#c3c6d7]">
            {pagedListings.map((item, index) => {
              const isVIP = item.premium_until && new Date(item.premium_until) > new Date();
              const progressPercent = Math.min(100, Math.max(0, (getDaysRemaining(item.expires_at) / 30) * 100));
              const daysLeft = getDaysRemaining(item.expires_at);
              const confirmed = item.confirmed_count || 0;
              const pending = item.pending_count || 0;
              const cancelled = item.cancelled_count || 0;
              return (
                <div key={item.listing_id} className={`grid grid-cols-[minmax(300px,2.3fr)_minmax(130px,1fr)_minmax(145px,1fr)_minmax(90px,.8fr)_minmax(90px,.8fr)_minmax(80px,.7fr)_minmax(125px,1fr)_minmax(145px,1.1fr)] items-center px-4 py-3.5 transition-colors hover:bg-gray-50/50 ${isVIP && index === 0 ? 'bg-[#fffbeb]' : ''}`}>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative h-11 w-11 flex-shrink-0 overflow-hidden rounded-lg border border-[#f1f5f9] bg-gray-100"><div className="absolute inset-0 flex items-center justify-center"><Building2 size={18} className="text-gray-300" /></div>{item.images?.[0] && <img src={getImageUrl(item.images[0])} alt="" className="relative h-full w-full object-cover" onError={(event) => { event.currentTarget.remove(); }} />}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {isVIP && <Star3D size={16} />}
                        <p className={`truncate text-sm font-semibold ${['hidden', 'locked'].includes(item.status) ? 'text-red-600' : 'text-[#191b23]'}`}>
                          {item.title}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-[#737686]">{item.building_name} · {item.room_number}</p>
                      {['hidden', 'locked'].includes(item.status) && item.status_reason && (
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-bold text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">
                            ⚠ {item.status_reason}
                          </span>
                          {item.status_reason !== 'Đang khiếu nại - Chờ Admin xét duyệt' && (
                            <button
                              type="button"
                              onClick={() => handleOpenDispute(item)}
                              className="text-[9px] font-extrabold uppercase tracking-wider text-white bg-red-600 hover:bg-red-700 px-2 py-0.5 rounded shadow transition-all active:scale-95 cursor-pointer"
                            >
                              Khiếu nại
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0 px-3"><p className="truncate text-sm font-bold text-[#3b2870]">{new Intl.NumberFormat('vi-VN').format(item.rent_price)}đ</p></div>
                  <div className="min-w-0 px-3"><div className="mb-1.5 flex items-center gap-1.5"><ShieldCheck size={12} className="shrink-0 text-[#737686]" /><span className={`truncate text-xs font-medium ${daysLeft > 5 ? 'text-[#191b23]' : 'text-red-500'}`}>{daysLeft > 0 ? `Còn ${daysLeft} ngày` : 'Hết hạn'}</span></div><div className="h-1 w-full max-w-20 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-gradient-to-r from-[#1e40af] to-[#3aa882] transition-all duration-300" style={{ width: `${progressPercent}%` }} /></div></div>
                  <div className="min-w-0 px-3 text-center"><span className="text-sm font-bold text-[#191b23]">{item.views?.toLocaleString() || 0}</span></div>
                  <div className="min-w-0 px-3 text-center"><span className="text-sm font-bold text-[#191b23]">{item.booking_count || 0}</span><div className="mt-1"><MultiColorProgress values={[confirmed, pending, cancelled]} /></div></div>
                  <div className="min-w-0 px-3 text-center"><span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#1e40af] text-xs font-bold text-[#1e40af]">{confirmed}</span></div>
                  <div className="min-w-0 px-3 text-center"><span className={`inline-flex max-w-full rounded-full border px-2.5 py-1 text-center text-[11px] font-semibold leading-tight ${getEffectiveStatus(item) === 'active' ? 'border-[#bbf7d0] bg-[#dcfce7] text-[#16a34a]' : getEffectiveStatus(item) === 'paused' ? 'border-[#fde68a] bg-[#fef3c7] text-[#b45309]' : getEffectiveStatus(item) === 'expired' ? 'border-slate-300 bg-slate-100 text-slate-600' : getEffectiveStatus(item) === 'hidden' ? 'border-red-200 bg-red-50 text-red-600' : getEffectiveStatus(item) === 'locked' ? 'border-red-300 bg-red-100 text-red-800 font-bold' : 'bg-gray-100 text-gray-600'}`}>{getEffectiveStatus(item) === 'active' ? 'HOẠT ĐỘNG' : getEffectiveStatus(item) === 'paused' ? 'TẠM DỪNG' : getEffectiveStatus(item) === 'expired' ? 'HẾT HẠN' : getEffectiveStatus(item) === 'hidden' ? 'TẠM ẨN' : getEffectiveStatus(item) === 'locked' ? 'BỊ KHÓA' : item.status}</span>{isVIP && getEffectiveStatus(item) === 'active' && <div className="mt-1"><span className="inline-flex items-center gap-0.5 rounded-full bg-[#fef9c3] px-2 py-0.5 text-[10px] font-semibold text-[#b45309]"><Star size={8} fill="currentColor" /> VIP</span></div>}</div>
                  <div className="flex min-w-0 items-center justify-end gap-1 px-3"><button onClick={() => { setSelectedListingToPromote(item); setIsPromoteModalOpen(true); }} className="rounded-lg p-1.5 text-[#737686] transition-colors hover:bg-indigo-50 hover:text-indigo-600" title="Quảng cáo"><Megaphone size={15} /></button><button onClick={() => handleEdit(item)} className="rounded-lg p-1.5 text-[#737686] transition-colors hover:bg-gray-100 hover:text-[#1e40af]" title="Chỉnh sửa"><Pencil size={15} /></button><button onClick={() => handleOpenRenew(item)} disabled={renewingListing === item.listing_id} className="rounded-lg p-1.5 text-[#737686] transition-colors hover:bg-green-50 hover:text-[#004ac6]" title="Gia hạn"><RotateCw size={15} /></button><button onClick={() => handleDuplicate(item)} className="rounded-lg p-1.5 text-[#737686] transition-colors hover:bg-gray-100 hover:text-[#3b2870]" title="Sao chép"><Copy size={15} /></button><button onClick={() => handleDelete(item)} className="rounded-lg p-1.5 text-[#737686] transition-colors hover:bg-red-50 hover:text-red-500" title="Xóa"><Trash2 size={15} /></button></div>
                </div>
              );
            })}
            {filteredListings.length === 0 && <div className="py-16 text-center"><Building2 size={40} className="mx-auto mb-3 text-gray-300" /><p className="font-medium text-[#737686]">Không có tin đăng nào phù hợp</p></div>}
          </div>
          </div>
          {filteredListings.length > 0 && (
            <div className="flex items-center justify-between border-t border-[#c3c6d7] px-4 py-3">
              <span className="text-xs text-[#737686]">Hiển thị {pagedListings.length}/{filteredListings.length} tin đăng</span>
              <div className="flex items-center gap-1">
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#e2e8f0] disabled:opacity-30"><ChevronLeft size={14} className="text-[#434655]" /></button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                  <button key={p} onClick={() => setPage(p)} className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold" style={p === currentPage ? { backgroundColor: '#2563eb', color: 'white' } : { border: '1px solid #e2e8f0', color: '#434655' }}>{p}</button>
                ))}
                <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#e2e8f0] disabled:opacity-30"><ArrowLeft size={14} className="rotate-180 text-[#434655]" /></button>
              </div>
            </div>
          )}
        </div>
      </div>

      {isSelectRoomOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="flex max-h-[75vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e2e8f0] p-4">
              <div><h2 className="text-base font-bold text-[#191b23]">{duplicateSource ? `Chọn phòng để sao chép tin "${duplicateSource.title}"` : 'Chọn phòng để đăng tin'}</h2><p className="mt-0.5 text-xs text-[#737686]">Chỉ hiển thị phòng trống thật từ CSDL</p></div>
              <button onClick={() => { setIsSelectRoomOpen(false); setDuplicateSource(null); }} className="rounded-lg p-1.5 transition-colors hover:bg-gray-100"><X size={18} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{roomsLoading ? <div className="flex justify-center py-16"><Spinner size="md" /></div> : availableRooms.length > 0 ? <div className="grid gap-3">{availableRooms.map(room => <button key={room.room_id} onClick={() => handleRoomSelect(room)} className="flex items-center justify-between rounded-xl border border-[#e2e8f0] px-4 py-4 text-left transition-colors hover:border-[#1e40af] hover:bg-[#f6fffb]"><div><p className="font-bold text-[#191b23]">{room.building_name} · Phòng {room.room_number}</p><p className="mt-1 text-sm text-[#434655]">Tầng {room.floor || 1} · {room.area || 0}m² · {new Intl.NumberFormat('vi-VN').format(room.base_price || 0)}đ/tháng</p></div><div className="rounded-full bg-[#ecfdf5] px-3 py-1.5 text-xs font-semibold text-[#1e40af]">Trống</div></button>)}</div> : <div className="py-12 text-center text-[#737686]"><p className="font-medium">Chưa có phòng trống để đăng tin</p><p className="mt-1 text-sm">Hãy tạo hoặc chuyển trạng thái phòng sang trống trong quản lý tòa nhà.</p></div>}</div>
          </div>
        </div>
      )}

      {createListingRoom && (
        <CreateListingModal
          room={createListingRoom}
          onClose={() => setCreateListingRoom(null)}
          onCreated={() => {
            setCreateListingRoom(null);
            fetchListings();
          }}
        />
      )}

      {showRenewalModal && selectedRenewListing && (
        <RenewalModal
          isOpen={showRenewalModal}
          onClose={() => { setShowRenewalModal(false); setSelectedRenewListing(null); }}
          listing={selectedRenewListing}
          onConfirm={handleConfirmRenew}
          plans={renewalPlans}
          walletBalance={walletBalance}
          loadingPlans={plansLoading}
        />
      )}
 
      {showDisputeModal && selectedDisputeListing && (
        <DisputeModal
          isOpen={showDisputeModal}
          onClose={() => { setShowDisputeModal(false); setSelectedDisputeListing(null); }}
          listing={selectedDisputeListing}
          onConfirm={handleConfirmDispute}
        />
      )}
 
      {isPromoteModalOpen && <PromoteModal isOpen={isPromoteModalOpen} onClose={() => setIsPromoteModalOpen(false)} listing={selectedListingToPromote} />}
    </div>
  );
};

export default Listings;
