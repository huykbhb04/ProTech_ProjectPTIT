import { Fragment, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Users, MapPin, Clock3, Info, Search, LoaderCircle, CalendarDays,
  MessageCircle, ChevronLeft, ChevronRight, BadgeCheck, Cigarette, PawPrint,
  Sparkles, RotateCcw, X, Banknote, SlidersHorizontal, CheckCircle2, Bookmark, ArrowDownUp, Home, FileText,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import RoommateAreaPicker from '../../components/RoommateAreaPicker';
import api from '../../services/api';
import chatService from '../../services/chatService';
import { resolveQuickCategoryTabs } from '../../utils/quickCategories';
import { getRoleBasePath } from '../../utils/rolePaths';
import './RoommateMatching.css';

const defaults = {
  schema_version: 2, gender: '', smoking: '', pets: '', cleanliness: 2, shared_meals: 2,
  sleep_start: '23:00', sleep_end: '01:00', wake_start: '06:00', wake_end: '08:00',
  area: null, radius_meters: 3000, move_in: '', lease_months: 6,
};
const DEFAULT_BUDGET = { min: 2000000, max: 3000000 };

const searchStatuses = [
  { id: 'active', label: 'Đang tìm', description: 'Hồ sơ xuất hiện trong kết quả tìm bạn của người khác.' },
  { id: 'hidden', label: 'Tạm ẩn', description: 'Hồ sơ được giữ lại và không xuất hiện trong các lần tìm kiếm mới.' },
  { id: 'matched', label: 'Đã tìm được bạn', description: 'Đã ngừng tìm bạn. Hồ sơ được giữ lại để bạn có thể tìm lại khi cần.' },
];

const GENDER_LABELS = { male: 'Nam', female: 'Nữ', other: 'Khác' };
const CLEANLINESS_LABELS = ['Rất gọn gàng', 'Khá gọn gàng', 'Bình thường', 'Khá thoải mái'];
const MEALS_LABELS = ['Tự túc', 'Thỉnh thoảng ăn chung', 'Thường xuyên ăn chung'];
const DETAIL_LABELS = { location: 'Khu vực', budget: 'Ngân sách', schedule: 'Giờ giấc', habits: 'Thói quen', duration: 'Thời gian thuê' };
const RESULTS_PAGE_SIZE = 6;

function pageList(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  return [...new Set([1, 2, current - 1, current, current + 1, total - 1, total])].filter(p => p >= 1 && p <= total).sort((a, b) => a - b);
}
const formatVnd = n => new Intl.NumberFormat('vi-VN').format(Number(n || 0));
const formatDate = iso => {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('vi-VN');
};
const formatLease = months => (months ? (months >= 24 ? 'Trên 12 tháng' : `${months} tháng`) : null);

function HabitTag({ icon, children }) {
  return <span className="inline-flex items-center gap-1 rounded-lg bg-[#f3f3fe] px-2.5 py-1 text-[12px] font-medium text-[#515d81]">
    {icon} {children}
  </span>;
}

// A tenant who offers a free place: the guest sees where it is and how many places are left.
function RoomOffer({ room }) {
  if (!room) return null;
  return (
    <p className="mb-3 flex items-start gap-2 rounded-lg bg-[#eff4ff] px-3 py-2 text-[12.5px] font-medium text-[#1d4ed8]">
      <Home size={15} className="mt-0.5 shrink-0" />
      <span>Đang ở {room.building_name} - Phòng {room.room_number} · còn {room.open_slots} chỗ</span>
    </p>
  );
}

function MatchDetailModal({ match, onClose, onMessage, sending }) {
  if (!match) return null;
  const subParts = [match.age ? `${match.age} tuổi` : null, GENDER_LABELS[match.gender] || null].filter(Boolean).join(' • ');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="w-full max-w-[460px] max-h-[88vh] overflow-y-auto rounded-2xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-[#e2e8f0] px-6 py-4">
          <h3 className="text-[16px] font-bold text-[#0c1a3a]">Hồ sơ bạn cùng phòng</h3>
          <button type="button" onClick={onClose} aria-label="Đóng" className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-6 space-y-5">
          <div className="flex items-center gap-4">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-indigo-50 text-[#2563eb] grid place-items-center text-[22px] font-bold">
              {match.avatar_url ? <img src={match.avatar_url} alt={match.full_name} className="h-full w-full object-cover" /> : (match.full_name?.slice(0, 1) || 'B')}
            </div>
            <div>
              <p className="flex items-center gap-1 text-[16px] font-bold text-[#191b23]">
                {match.full_name}
                {match.is_verified && <BadgeCheck size={16} className="text-[#2563eb]" fill="currentColor" stroke="white" />}
              </p>
              {subParts && <p className="text-[13px] text-[#737686]">{subParts}</p>}
            </div>
          </div>

          <RoomOffer room={match.room} />

          <div className="rounded-xl bg-indigo-50 px-4 py-3 flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#434655]">Độ phù hợp tổng thể</span>
            <span className="text-[22px] font-bold text-[#2563eb]">{Math.round(match.match_score)}<span className="text-[13px] font-medium text-[#737686]">/100</span></span>
          </div>

          {match.match_details && (
            <div className="space-y-2.5">
              {Object.entries(match.match_details).map(([key, value]) => (
                <div key={key}>
                  <div className="flex items-center justify-between text-[12px] font-medium text-[#515d81] mb-1">
                    <span>{DETAIL_LABELS[key] || key}</span><span>{Math.round(value)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#e2e8f0]"><div className="h-1.5 rounded-full bg-[#2563eb]" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2 text-[13px] text-[#191b23]">
            <p className="flex items-center gap-2"><Banknote size={16} className="text-[#2563eb]" /> {formatVnd(match.budget_min)} - {formatVnd(match.budget_max)} đ/tháng</p>
            {match.location_label && <p className="flex items-center gap-2"><MapPin size={16} className="text-[#2563eb]" /> {match.location_label}</p>}
            {(formatDate(match.move_in) || formatLease(match.lease_months)) && (
              <p className="flex items-center gap-2"><CalendarDays size={16} className="text-[#2563eb]" /> {[formatDate(match.move_in), formatLease(match.lease_months) && `Thuê ${formatLease(match.lease_months)}`].filter(Boolean).join(' • ')}</p>
            )}
          </div>

          {match.habit_tags?.length > 0 && <div className="flex flex-wrap gap-1.5">{match.habit_tags.map(tag => <span key={tag} className="rounded-lg bg-[#f3f3fe] px-2.5 py-1 text-[12px] font-medium text-[#515d81]">{tag}</span>)}</div>}

          <p className="text-[12px] text-[#737686] leading-relaxed">{match.match_reasoning}</p>

          <button type="button" onClick={() => onMessage(match.user_id)} disabled={sending} className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-4 py-3 text-[14px] font-semibold text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60">
            <MessageCircle size={16} /> {sending ? 'Đang mở…' : 'Nhắn tin'}
          </button>
        </div>
      </div>
    </div>
  );
}

function MatchCard({ match, onMessage, onViewProfile, onToggleSave, savingToggle, sending }) {
  const subParts = [match.age ? `${match.age} tuổi` : null, GENDER_LABELS[match.gender] || null].filter(Boolean).join(' • ');
  const leaseInfo = [formatDate(match.move_in), formatLease(match.lease_months) && `Thuê ${formatLease(match.lease_months)}`].filter(Boolean).join(' • ');
  const highMatch = match.match_score >= 90;
  return (
    <article className="flex flex-col justify-between rounded-xl border border-[#e2e8f0] bg-white p-6 transition-all hover:border-[#2563eb]/40 hover:shadow-md">
      <div>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-[#e2e8f0] bg-indigo-50 text-[#2563eb] grid place-items-center text-[20px] font-bold">
              {match.avatar_url ? <img src={match.avatar_url} alt={match.full_name} className="h-full w-full object-cover" /> : (match.full_name?.slice(0, 1) || 'B')}
            </div>
            <div className="min-w-0">
              <h3 className="flex items-center gap-1 text-[15px] font-semibold text-[#191b23]">
                <span className="break-words">{match.full_name}</span>
                {match.is_verified && <BadgeCheck size={15} className="shrink-0 text-[#2563eb]" fill="currentColor" stroke="white" />}
              </h3>
              {subParts && <p className="text-[12px] text-[#737686]">{subParts}</p>}
            </div>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold ${highMatch ? 'bg-indigo-50 text-[#2563eb]' : 'bg-[#f3f3fe] text-[#515d81]'}`}>
            {Math.round(match.match_score)}% Phù hợp
          </span>
        </div>

        <RoomOffer room={match.room} />
        <div className="mb-4 space-y-2 border-b border-[#e2e8f0] pb-4 text-[13px] text-[#191b23]">
          <p className="flex items-center gap-2"><Banknote size={15} className="text-[#2563eb]" /> <span>{formatVnd(match.budget_min)} - {formatVnd(match.budget_max)} đ/tháng</span></p>
          {match.location_label && <p className="flex items-center gap-2"><MapPin size={15} className="shrink-0 text-[#2563eb]" /> <span className="line-clamp-1">{match.location_label}</span></p>}
          {leaseInfo && <p className="flex items-center gap-2"><CalendarDays size={15} className="text-[#2563eb]" /> <span>{leaseInfo}</span></p>}
        </div>

        <div className="mb-5 flex flex-wrap gap-1.5">
          {match.habit_tags?.includes('Có hút thuốc') && <HabitTag icon={<Cigarette size={13} />}>Có hút thuốc</HabitTag>}
          {match.habit_tags?.includes('Không hút thuốc') && <HabitTag icon={<Cigarette size={13} />}>Không hút thuốc</HabitTag>}
          {match.habit_tags?.includes('Có nuôi thú cưng') && <HabitTag icon={<PawPrint size={13} />}>Có nuôi thú cưng</HabitTag>}
          {match.habit_tags?.includes('Không nuôi thú cưng') && <HabitTag icon={<PawPrint size={13} />}>Không nuôi thú cưng</HabitTag>}
          {(match.habit_tags || []).filter(t => CLEANLINESS_LABELS.includes(t)).map(t => <HabitTag key={t} icon={<Sparkles size={13} />}>{t}</HabitTag>)}
          {match.sleep_start && match.sleep_end && <HabitTag icon={<Clock3 size={13} />}>Ngủ {match.sleep_start} - {match.sleep_end}</HabitTag>}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => onMessage(match.user_id)} disabled={sending} className="flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2563eb] px-3 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60">
          <MessageCircle size={16} className="shrink-0" /> {sending ? 'Đang mở…' : 'Nhắn tin'}
        </button>
        <button type="button" onClick={() => onViewProfile(match)} className="whitespace-nowrap rounded-lg border border-[#e2e8f0] px-3.5 py-2.5 text-[14px] font-semibold text-[#191b23] transition-colors hover:bg-[#f3f3fe]">
          Xem hồ sơ
        </button>
        <button type="button" aria-label={match.is_saved ? 'Bỏ lưu hồ sơ' : 'Lưu hồ sơ'} aria-pressed={match.is_saved} disabled={savingToggle} onClick={() => onToggleSave(match.user_id)} className={`shrink-0 rounded-lg border p-2.5 transition-colors disabled:opacity-60 ${match.is_saved ? 'border-[#2563eb] text-[#2563eb]' : 'border-[#e2e8f0] text-[#737686] hover:bg-[#f3f3fe]'}`}>
          <Bookmark size={16} fill={match.is_saved ? 'currentColor' : 'none'} />
        </button>
      </div>
    </article>
  );
}

function RuleField({ name, title, subject, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2.5 text-[14px] font-semibold text-[#191b23]">{title} <span className="text-[#ba1a1a]">*</span></legend>
      <div className="space-y-2">
        {[
          ['allowed_has', title === 'Thú cưng' ? 'Được — Tôi có thú cưng' : `Được — Tôi có ${subject}`],
          ['allowed_none', `Được — Tôi không ${subject}`],
          ['not_allowed', 'Không được'],
        ].map(([id, text]) => (
          <label key={id} className={`flex cursor-pointer items-center gap-2.5 ${value === id ? 'text-[#2563eb] font-semibold' : 'text-[#191b23]'}`}>
            <input required type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} className="h-4 w-4 border-[#c3c6d7] text-[#2563eb] focus:ring-[#2563eb]/20" />
            <span className="text-[13px]">{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TimeRange({ title, prefix, values, onChange }) {
  const overnight = values[`${prefix}_end`] < values[`${prefix}_start`];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 items-start sm:items-center gap-3 pt-3 first:pt-0">
      <span className="sm:col-span-3 text-[14px] font-medium text-[#191b23]">{title}</span>
      <div className="sm:col-span-9 flex items-center gap-3">
        <input aria-label={`${title} từ`} required type="time" value={values[`${prefix}_start`]} onChange={e => onChange(`${prefix}_start`, e.target.value)} className="w-full rounded-lg border border-[#e2e8f0] px-3.5 py-2 text-[14px] text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
        <span className="text-[#737686]">–</span>
        <input aria-label={`${title} đến`} required type="time" value={values[`${prefix}_end`]} onChange={e => onChange(`${prefix}_end`, e.target.value)} className="w-full rounded-lg border border-[#e2e8f0] px-3.5 py-2 text-[14px] text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
        {overnight && <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-[#2563eb] whitespace-nowrap">Hôm sau</span>}
      </div>
    </div>
  );
}

export default function RoommateMatching() {
  const navigate = useNavigate();
  const { user } = useSelector(state => state.auth);
  const basePath = getRoleBasePath(user?.role);
  const [values, setValues] = useState(defaults);
  const [budget, setBudget] = useState(DEFAULT_BUDGET);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [matches, setMatches] = useState(null);
  const [profileStatus, setProfileStatus] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  // For a tenant: the room with a free place this search is for (or why there is none).
  const [viewer, setViewer] = useState({ vacancy: null, eligible: true, reason: '' });
  const isTenant = user?.role === 'tenant';
  const [statusNotice, setStatusNotice] = useState('');
  const [toast, setToast] = useState('');
  const showToast = message => setToast(message);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(timer);
  }, [toast]);
  const [messageTarget, setMessageTarget] = useState(null);
  const [viewingMatch, setViewingMatch] = useState(null);
  const [categories, setCategories] = useState([]);
  const quickCategoryTabs = useMemo(() => resolveQuickCategoryTabs(categories), [categories]);
  const [resultsSort, setResultsSort] = useState('match');
  const [savingTarget, setSavingTarget] = useState(null);
  const [resultsPage, setResultsPage] = useState(1);
  const isSearchActive = profileStatus === 'active';
  const currentStatus = searchStatuses.find(item => item.id === profileStatus);
  const change = (key, value) => setValues(previous => ({ ...previous, [key]: value }));

  useEffect(() => {
    api.get('/categories').then(({ data }) => setCategories(Array.isArray(data) ? data : [])).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    if (user?.role !== 'guest' && user?.role !== 'tenant') {
      setProfileLoadFailed(true);
      setError('Chức năng tìm bạn cùng phòng chỉ dành cho khách đang tìm phòng hoặc người thuê còn chỗ trống trong phòng.');
      setLoadingProfile(false);
      return () => { active = false; };
    }
    (async () => {
      try {
        const { data } = await api.get('/roommates/profile');
        if (!active) return;
        setViewer({ vacancy: data.vacancy || null, eligible: data.eligible !== false, reason: data.reason || '' });
        if (data.eligible === false) return;
        if (!data.profile) {
          // A new tenant search is for their own room: start the map at the building.
          const place = data.vacancy?.coordinates;
          if (place?.lat && place?.lng) setValues(previous => ({ ...previous, area: { lat: Number(place.lat), lng: Number(place.lng), label: data.vacancy.address_full || data.vacancy.building_name } }));
          return;
        }
        const p = data.profile;
        setProfileStatus(p.status);
        const vector = typeof p.lifestyle_vector === 'string' ? JSON.parse(p.lifestyle_vector) : p.lifestyle_vector;
        // Old slider profiles cannot be mapped safely to the new mandatory rules.
        if (vector?.schema_version === 2) setValues({ ...defaults, ...vector });
        setBudget({ min: Number(p.budget_min) || DEFAULT_BUDGET.min, max: Number(p.budget_max) || DEFAULT_BUDGET.max });
        // Already saved and searching: go straight to the results list instead of making them redo the form.
        if (p.status === 'active') {
          try {
            const matchesRes = await api.get('/roommates/matches');
            if (active) setMatches(matchesRes.data);
          } catch { /* fall back to the form if matches can't be fetched right now */ }
        }
      } catch (err) {
        if (active) {
          setProfileLoadFailed(true);
          setError(err.response?.data?.message || 'Không tải được hồ sơ. Vui lòng tải lại trang trước khi lưu thay đổi.');
        }
      } finally {
        if (active) setLoadingProfile(false);
      }
    })();
    return () => { active = false; };
  }, [user?.role]);

  const updateSearchStatus = async status => {
    if (statusUpdating || submitting || status === profileStatus) return;
    setStatusUpdating(true);
    setStatusNotice('');
    setError('');
    try {
      const { data } = await api.patch('/roommates/profile/status', { status });
      setProfileStatus(data.status);
      setMatches(null);
      setStatusNotice(
        data.status === 'active' ? 'Đã bật tìm bạn trở lại. Hồ sơ của bạn có thể được gợi ý cho người khác.'
          : data.status === 'matched' ? 'Đã đánh dấu tìm được bạn cùng phòng. Hồ sơ được giữ lại, bạn có thể tìm lại khi cần.'
            : 'Đã tạm ẩn hồ sơ khỏi các lần tìm kiếm mới.'
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Không cập nhật được trạng thái. Vui lòng thử lại.');
    } finally { setStatusUpdating(false); }
  };

  const toggleSave = async userId => {
    if (savingTarget) return;
    setSavingTarget(userId);
    try {
      const { data } = await api.post('/roommates/saved/toggle', { targetUserId: userId });
      setMatches(previous => previous && previous.map(m => (m.user_id === userId ? { ...m, is_saved: data.isSaved } : m)));
      showToast(data.message);
    } catch (err) { setError(err.response?.data?.message || 'Không lưu được hồ sơ. Vui lòng thử lại.'); }
    finally { setSavingTarget(null); }
  };

  const openMessage = async userId => {
    if (messageTarget) return;
    setMessageTarget(userId);
    try {
      const { conversationId } = await chatService.createDirect(userId);
      navigate(`${basePath}/messages`, { state: { conversationId } });
    } catch (err) { setError(err.response?.data?.message || 'Không mở được cuộc trò chuyện.'); }
    finally { setMessageTarget(null); }
  };
  const submit = async event => {
    event.preventDefault();
    if (profileLoadFailed || statusUpdating || submitting) return;
    setError('');
    if (!values.area) return setError('Bạn hãy chọn một vị trí trên bản đồ.');
    if (!(Number(budget.min) > 0 && Number(budget.max) > Number(budget.min))) return setError('Ngân sách tối đa phải lớn hơn ngân sách tối thiểu.');
    if (Number(budget.min) % 1000 !== 0 || Number(budget.max) % 1000 !== 0) return setError('Ngân sách phải là bội số của 1.000 đồng.');
    if (values.sleep_start === values.sleep_end || values.wake_start === values.wake_end) return setError('Hai đầu của mỗi khoảng giờ phải khác nhau.');
    setSubmitting(true);
    try {
      const saved = await api.post('/roommates/profile', { budget_min: Number(budget.min), budget_max: Number(budget.max), lifestyle_vector: values });
      setProfileStatus(saved.data.status);
      if (saved.data.status !== 'active') {
        setStatusNotice('Đã lưu thông tin. Hồ sơ vẫn được ẩn cho đến khi bạn bật lại tìm bạn.');
        showToast('Đã lưu tiêu chí tìm bạn cùng phòng!');
        return;
      }
      const { data } = await api.get('/roommates/matches');
      setMatches(data);
      showToast('Đã lưu tiêu chí! Đang tìm bạn cùng phòng phù hợp...');
    } catch (err) { setError(err.response?.data?.message || 'Không thể tìm bạn lúc này. Vui lòng thử lại.'); }
    finally { setSubmitting(false); }
  };
  const resetToDefaults = () => {
    if (submitting || statusUpdating) return;
    setValues(defaults);
    setBudget(DEFAULT_BUDGET);
    setError('');
    setStatusNotice('Đã đặt lại tiêu chí về mặc định. Nhấn lưu để áp dụng.');
    showToast('Đã đặt lại tiêu chí về mặc định.');
  };

  const sortedMatches = useMemo(() => {
    const list = [...(matches || [])];
    if (resultsSort === 'budget_asc') list.sort((a, b) => (Number(a.budget_min) + Number(a.budget_max)) / 2 - (Number(b.budget_min) + Number(b.budget_max)) / 2);
    else if (resultsSort === 'recent') list.sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
    else list.sort((a, b) => b.match_score - a.match_score || a.user_id - b.user_id);
    return list;
  }, [matches, resultsSort]);
  const totalResultPages = Math.max(1, Math.ceil(sortedMatches.length / RESULTS_PAGE_SIZE));
  const currentResultsPage = Math.min(resultsPage, totalResultPages);
  const pagedMatches = sortedMatches.slice((currentResultsPage - 1) * RESULTS_PAGE_SIZE, currentResultsPage * RESULTS_PAGE_SIZE);

  const appliedChips = [
    values.gender && { icon: Users, text: GENDER_LABELS[values.gender] },
    { icon: Banknote, text: `${formatVnd(budget.min)} - ${formatVnd(budget.max)} đ/tháng` },
    values.area?.label && { icon: MapPin, text: `Bán kính ${values.radius_meters / 1000}km - ${values.area.label}` },
    values.pets === 'not_allowed' && { icon: PawPrint, text: 'Không thú cưng' },
    { icon: Clock3, text: `Ngủ ${values.sleep_start} - ${values.sleep_end}` },
  ].filter(Boolean);

  return (
    <div className="min-h-screen bg-[#faf8ff] text-[#191b23]">
      {!isTenant && <div className="border-b border-[#c3c6d7]/60 bg-white">
        <div className="mx-auto max-w-[1280px] px-4 md:px-8 h-12 flex items-center gap-6 overflow-x-auto no-scrollbar">
          {quickCategoryTabs.map(cat => (
            <Link key={cat.id} to={`/guest/discover?category=${cat.id}`} className="shrink-0 whitespace-nowrap py-3 text-[14px] font-medium text-[#515d81] transition-colors hover:text-[#2563eb]">
              {cat.name}
            </Link>
          ))}
          <Link to={`${basePath}/roommates`} aria-current="page" className="shrink-0 whitespace-nowrap border-b-2 border-[#2563eb] py-3 text-[14px] font-bold text-[#2563eb]">
            Tìm bạn cùng phòng
          </Link>
        </div>
      </div>}

      <main className="mx-auto max-w-[1280px] px-4 md:px-8 py-8">
        {isTenant && !loadingProfile && !viewer.eligible && (
          <section className="mx-auto max-w-xl rounded-2xl border border-dashed border-[#c3c6d7] bg-white p-10 text-center">
            <Users size={36} className="mx-auto mb-5 text-[#2563eb]" />
            <h1 className="text-[20px] font-bold text-[#191b23]">Chưa thể tìm thêm bạn cùng phòng</h1>
            <p className="mt-2 text-[14px] leading-relaxed text-[#515d81]">{viewer.reason}</p>
            <Link to="/tenant/contract" className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#1d4ed8]">
              <FileText size={16} /> Xem hợp đồng của tôi
            </Link>
          </section>
        )}

        {isTenant && viewer.vacancy && (
          <section className="mb-6 flex items-start gap-3 rounded-xl border border-[#bfdbfe] bg-[#eff4ff] p-4 text-[14px] text-[#1d4ed8]">
            <Home size={20} className="mt-0.5 shrink-0" />
            <p>
              Phòng <strong>{viewer.vacancy.room_number}</strong> tại <strong>{viewer.vacancy.building_name}</strong> còn <strong>{viewer.vacancy.open_slots} chỗ</strong> ({viewer.vacancy.occupants}/{viewer.vacancy.max_occupants} người đang ở).
              Khi bật tìm bạn, khách đang tìm phòng sẽ thấy tên tòa nhà, số phòng và số chỗ còn trống của bạn.
            </p>
          </section>
        )}

        {(!isTenant || viewer.eligible) && matches === null && (
          <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-[26px] md:text-[30px] font-bold text-[#0c1a3a] tracking-tight">{isTenant ? 'Tìm thêm bạn cùng phòng' : 'Thiết lập hồ sơ & Tiêu chí tìm bạn ở ghép'}</h1>
              <p className="mt-1.5 max-w-2xl text-[15px] text-[#515d81]">{isTenant ? 'Cho biết thói quen sinh hoạt và mức tiền phòng mỗi người, hệ thống gợi ý khách đang tìm phòng phù hợp để ở cùng bạn.' : 'Tùy chỉnh thói quen sinh hoạt, ngân sách và khu vực mong muốn để hệ thống gợi ý bạn cùng phòng phù hợp nhất.'}</p>
            </div>
            <button type="submit" form="rm-criteria-form" disabled={submitting || statusUpdating || profileLoadFailed} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60">
              {submitting ? <LoaderCircle size={17} className="animate-spin" /> : <CheckCircle2 size={17} />}
              {submitting ? 'Đang xử lý…' : profileStatus && !isSearchActive ? 'Lưu thông tin' : 'Lưu & Tìm người phù hợp'}
            </button>
          </div>
        )}

        {!loadingProfile && !profileLoadFailed && viewer.eligible && (
          <section className="mb-6 rounded-xl border border-[#e2e8f0] bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-bold text-[#0c1a3a]">Trạng thái tìm bạn</h2>
                <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-[#737686]">{currentStatus?.description || 'Bạn chưa đăng hồ sơ. Hoàn thiện thông tin và nhấn tìm bạn để bắt đầu.'}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                <span className="text-[13px] font-semibold text-[#515d81] whitespace-nowrap">{currentStatus?.label || 'Chưa bật'}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isSearchActive}
                  disabled={!profileStatus || statusUpdating || submitting}
                  onClick={() => updateSearchStatus(isSearchActive ? 'hidden' : 'active')}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${isSearchActive ? 'bg-[#2563eb]' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${isSearchActive ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>
            </div>
            {(statusUpdating || statusNotice) && <p className="mt-3 text-[12px] text-[#2563eb]" role="status" aria-live="polite">{statusUpdating ? 'Đang cập nhật trạng thái…' : statusNotice}</p>}
            {profileStatus && profileStatus !== 'matched' && (
              <button type="button" disabled={statusUpdating || submitting} onClick={() => updateSearchStatus('matched')} className="mt-3 text-[12.5px] font-semibold text-[#2563eb] underline underline-offset-2 disabled:opacity-60">
                Đã tìm được bạn cùng phòng — dừng tìm
              </button>
            )}
          </section>
        )}

        {error && <div role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-[#ba1a1a]">{error}</div>}

        {loadingProfile ? (
          <div role="status" className="flex items-center justify-center gap-2.5 py-24 text-[#737686]"><LoaderCircle className="animate-spin" /> Đang tải hồ sơ…</div>
        ) : !viewer.eligible ? null : matches !== null ? (
          <section aria-live="polite">
            <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-3">
                  <h1 className="text-[24px] md:text-[26px] font-bold text-[#191b23]">Bạn cùng phòng phù hợp với bạn</h1>
                  <span className="rounded-full bg-indigo-50 px-3 py-1 text-[12px] font-bold text-[#2563eb]">Tìm thấy {matches.length} người phù hợp</span>
                </div>
                <p className="max-w-xl text-[14px] text-[#737686]">Chỉ hiển thị người cùng giới tính, khớp điều kiện hút thuốc và thú cưng, có khu vực và khoảng ngân sách giao nhau. Điểm tương đồng theo hồ sơ; không phải xác suất sống chung thành công.</p>
              </div>
              <label className="flex shrink-0 items-center gap-2 self-start text-[13px] font-medium text-[#515d81] lg:self-auto">
                <ArrowDownUp size={16} /> Sắp xếp:
                <select value={resultsSort} onChange={e => { setResultsSort(e.target.value); setResultsPage(1); }} className="rounded-lg border border-[#e2e8f0] px-3 py-2 text-[13px] font-medium text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20">
                  <option value="match">Độ tương thích cao nhất</option>
                  <option value="budget_asc">Ngân sách thấp đến cao</option>
                  <option value="recent">Mới cập nhật</option>
                </select>
              </label>
            </div>

            {appliedChips.length > 0 && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e2e8f0] bg-white p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-[12px] font-semibold text-[#737686]">Tiêu chí đang áp dụng:</span>
                  {appliedChips.map((chip, i) => (
                    <span key={i} className="inline-flex items-center gap-1.5 rounded-full border border-[#e2e8f0] bg-[#f3f3fe] px-3 py-1.5 text-[12.5px] font-medium text-[#191b23]">
                      <chip.icon size={14} className="text-[#2563eb]" /> {chip.text}
                    </span>
                  ))}
                </div>
                <button type="button" onClick={() => setMatches(null)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[14px] font-semibold text-[#2563eb] transition-colors hover:bg-indigo-50">
                  <SlidersHorizontal size={16} /> Chỉnh sửa tiêu chí
                </button>
              </div>
            )}

            {matches.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-[#c3c6d7] bg-white p-14 text-center">
                <Users size={36} className="mx-auto mb-5 text-[#2563eb]" />
                <h3 className="text-[18px] font-bold text-[#191b23]">Chưa có hồ sơ đáp ứng tiêu chí</h3>
                <p className="mt-2 text-[14px] text-[#737686]">Bạn có thể điều chỉnh khu vực hoặc ngân sách và tìm lại sau.</p>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {pagedMatches.map(match => <MatchCard key={match.user_id} match={match} onMessage={openMessage} onViewProfile={setViewingMatch} onToggleSave={toggleSave} savingToggle={savingTarget === match.user_id} sending={messageTarget === match.user_id} />)}
                </div>
                <nav aria-label="Phân trang kết quả" className="flex items-center justify-center gap-2">
                  <button type="button" disabled={currentResultsPage === 1} onClick={() => setResultsPage(p => Math.max(1, p - 1))} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#e2e8f0] text-[#191b23] transition-colors hover:border-[#2563eb] hover:text-[#2563eb] disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft size={16} /></button>
                  {pageList(currentResultsPage, totalResultPages).map((p, i, arr) => (
                    <Fragment key={p}>
                      {i > 0 && p - arr[i - 1] > 1 && <span className="px-1 text-[#c3c6d7]">…</span>}
                      <button type="button" aria-current={p === currentResultsPage} onClick={() => setResultsPage(p)} className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border text-[13px] font-semibold transition-colors ${p === currentResultsPage ? 'border-[#2563eb] bg-[#2563eb] text-white' : 'border-[#e2e8f0] text-[#434655] hover:border-[#2563eb] hover:text-[#2563eb]'}`}>{p}</button>
                    </Fragment>
                  ))}
                  <button type="button" disabled={currentResultsPage === totalResultPages} onClick={() => setResultsPage(p => Math.min(totalResultPages, p + 1))} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#e2e8f0] text-[#191b23] transition-colors hover:border-[#2563eb] hover:text-[#2563eb] disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight size={16} /></button>
                </nav>
              </div>
            )}
          </section>
        ) : (
          <form id="rm-criteria-form" onSubmit={submit}>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              <section className="lg:col-span-6 rounded-xl border border-[#e2e8f0] bg-white p-6">
                <div className="mb-6 flex items-center gap-2.5">
                  <Users size={22} className="text-[#2563eb]" />
                  <h2 className="text-[18px] font-bold text-[#0c1a3a]">Lối sống &amp; Ngân sách</h2>
                </div>
                <div className="space-y-6">
                  <div>
                    <label htmlFor="rm-gender" className="mb-2 block text-[14px] font-medium text-[#191b23]">Giới tính của bạn</label>
                    <select id="rm-gender" required value={values.gender} onChange={e => change('gender', e.target.value)} className="w-full max-w-[240px] rounded-lg border border-[#e2e8f0] px-3.5 py-2.5 text-[14px] text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20">
                      <option value="">Chọn giới tính</option><option value="male">Nam</option><option value="female">Nữ</option><option value="other">Khác</option>
                    </select>
                    <p className="mt-1.5 text-[12px] text-[#737686]">Chỉ tìm người có cùng lựa chọn giới tính với bạn.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <RuleField name="smoking" title="Hút thuốc" subject="hút thuốc" value={values.smoking} onChange={v => change('smoking', v)} />
                    <RuleField name="pets" title="Thú cưng" subject="có thú cưng" value={values.pets} onChange={v => change('pets', v)} />
                  </div>

                  <div className="flex items-center gap-2.5 rounded-lg bg-indigo-50 px-3.5 py-2.5 text-[13px] text-[#1d4ed8]">
                    <Info size={18} className="shrink-0" /> <span>Chỉ gợi ý người đáp ứng cả hai điều kiện.</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="mb-2 block text-[14px] font-medium text-[#191b23]">Mức độ gọn gàng</span>
                      <select value={values.cleanliness} onChange={e => change('cleanliness', Number(e.target.value))} className="w-full rounded-lg border border-[#e2e8f0] px-3.5 py-2.5 text-[14px] text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20">
                        {CLEANLINESS_LABELS.map((text, i) => <option value={i + 1} key={text}>{text}</option>)}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-2 block text-[14px] font-medium text-[#191b23]">Ăn uống chung</span>
                      <select value={values.shared_meals} onChange={e => change('shared_meals', Number(e.target.value))} className="w-full rounded-lg border border-[#e2e8f0] px-3.5 py-2.5 text-[14px] text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20">
                        {MEALS_LABELS.map((text, i) => <option value={i + 1} key={text}>{text}</option>)}
                      </select>
                    </label>
                  </div>

                  <fieldset>
                    <legend className="mb-2 text-[14px] font-medium text-[#191b23]">{isTenant ? 'Tiền phòng mỗi người bạn muốn chia / tháng (VNĐ)' : 'Ngân sách mỗi người / tháng (VNĐ)'}</legend>
                    <div className="flex items-center gap-3">
                      <input aria-label="Ngân sách tối thiểu" placeholder="Từ" type="number" min="1000" step="1000" required value={budget.min} onChange={e => setBudget({ ...budget, min: e.target.value })} className="w-full rounded-lg border border-[#e2e8f0] px-3.5 py-2.5 text-[14px] text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
                      <span className="text-[#737686]">–</span>
                      <input aria-label="Ngân sách tối đa" placeholder="Đến" type="number" min="1000" step="1000" required value={budget.max} onChange={e => setBudget({ ...budget, max: e.target.value })} className="w-full rounded-lg border border-[#e2e8f0] px-3.5 py-2.5 text-[14px] text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
                    </div>
                    <p className="mt-1.5 text-[12px] text-[#737686]">Tiền thuê phòng, chưa bao gồm điện, nước và phí dịch vụ.</p>
                  </fieldset>

                  <hr className="border-[#e2e8f0]" />

                  <div>
                    <div className="mb-3 flex items-center gap-2"><Clock3 size={18} className="text-[#2563eb]" /><h3 className="text-[14px] font-bold text-[#0c1a3a]">Giờ giấc sinh hoạt</h3></div>
                    <TimeRange title="Giờ ngủ" prefix="sleep" values={values} onChange={change} />
                    <TimeRange title="Giờ dậy" prefix="wake" values={values} onChange={change} />
                  </div>
                </div>
              </section>

              <section className="lg:col-span-6 rounded-xl border border-[#e2e8f0] bg-white p-6">
                <div className="mb-2 flex items-center gap-2.5">
                  <MapPin size={22} className="text-[#2563eb]" />
                  <h2 className="text-[18px] font-bold text-[#0c1a3a]">{isTenant ? 'Vị trí phòng của bạn' : 'Khu vực muốn ở'}</h2>
                </div>
                <p className="mb-5 text-[13px] text-[#737686]">{isTenant ? 'Đã đặt sẵn tại tòa nhà bạn đang ở. Bạn có thể chỉnh điểm và bán kính để mở rộng hoặc thu hẹp kết quả.' : 'Chọn một điểm trên bản đồ và bán kính tìm phòng.'}</p>

                <RoommateAreaPicker area={values.area} radius={values.radius_meters} onChange={area => change('area', area)} />

                <div className="mt-5">
                  <div className="mb-2 flex items-center justify-between text-[14px] font-medium text-[#191b23]">
                    <span>Bán kính tìm phòng</span><strong className="font-semibold text-[#2563eb]">{values.radius_meters / 1000} km</strong>
                  </div>
                  <input type="range" min="500" max="10000" step="500" value={values.radius_meters} onChange={e => change('radius_meters', Number(e.target.value))} className="mb-3 w-full accent-[#2563eb]" />
                  <div className="grid grid-cols-4 gap-2.5">
                    {[1000, 3000, 5000, 10000].map(r => (
                      <button key={r} type="button" aria-pressed={values.radius_meters === r} onClick={() => change('radius_meters', r)} className={`rounded-full border py-1.5 text-[13px] font-semibold transition-colors ${values.radius_meters === r ? 'border-[#2563eb] bg-[#2563eb] text-white' : 'border-[#e2e8f0] text-[#191b23] hover:border-[#2563eb]'}`}>
                        {r / 1000} km
                      </button>
                    ))}
                  </div>
                </div>

                <hr className="my-5 border-[#e2e8f0]" />

                <div>
                  <div className="mb-4 flex items-center gap-2"><CalendarDays size={18} className="text-[#2563eb]" /><h3 className="text-[14px] font-bold text-[#0c1a3a]">Thời gian thuê</h3></div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="mb-2 block text-[14px] font-medium text-[#191b23]">{isTenant ? 'Ngày bạn cùng phòng chuyển vào' : 'Ngày chuyển vào'}</span>
                      <input required type="date" value={values.move_in} onChange={e => change('move_in', e.target.value)} className="w-full rounded-lg border border-[#e2e8f0] px-3.5 py-2.5 text-[14px] text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
                    </label>
                    <label className="block">
                      <span className="mb-2 block text-[14px] font-medium text-[#191b23]">Thời hạn thuê</span>
                      <select value={values.lease_months} onChange={e => change('lease_months', Number(e.target.value))} className="w-full rounded-lg border border-[#e2e8f0] px-3.5 py-2.5 text-[14px] text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20">
                        {[3, 6, 12, 24].map(n => <option value={n} key={n}>{n === 24 ? 'Trên 12 tháng' : `${n} tháng`}</option>)}
                      </select>
                    </label>
                  </div>
                </div>
              </section>
            </div>

            <div className="mt-8 flex flex-col items-center justify-end gap-3 border-t border-[#e2e8f0] pt-6 sm:flex-row">
              <button type="button" onClick={resetToDefaults} disabled={submitting || statusUpdating} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#e2e8f0] bg-white px-5 py-2.5 text-[14px] font-semibold text-[#191b23] transition-colors hover:bg-[#f3f3fe] disabled:opacity-60 sm:w-auto">
                <RotateCcw size={16} /> Đặt lại mặc định
              </button>
              <button type="submit" disabled={submitting || statusUpdating || profileLoadFailed} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-6 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60 sm:w-auto">
                {submitting ? <LoaderCircle size={18} className="animate-spin" /> : <Search size={18} />}
                {submitting ? 'Đang xử lý…' : 'Tìm bạn cùng phòng phù hợp'}
              </button>
            </div>
            <p className="mt-3 text-center text-[12px] text-[#737686]">
              {profileStatus && !isSearchActive ? 'Lưu thông tin không bật lại tìm kiếm. Bật công tắc “Trạng thái tìm bạn” khi bạn sẵn sàng.' : 'Kết quả được xếp theo độ tương đồng trên thang 100.'}
            </p>
          </form>
        )}
      </main>

      <MatchDetailModal match={viewingMatch} onClose={() => setViewingMatch(null)} onMessage={id => { setViewingMatch(null); openMessage(id); }} sending={messageTarget === viewingMatch?.user_id} />

      <div role="status" aria-live="polite" className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg bg-[#0c1a3a] px-4 py-3 text-[14px] text-white shadow-lg transition-opacity duration-200 ${toast ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        <CheckCircle2 size={18} className="text-[#dbe1ff]" /> <span>{toast}</span>
      </div>
    </div>
  );
}
