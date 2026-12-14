import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { getMyBuildings, createBuilding, updateBuilding, archiveBuilding, reset } from '../../features/properties/propertySlice';
import {
    Plus, House, Home, MapPin, Loader, Building2, Search, Grid3x3, List,
    X, Pencil, Archive, Eye, Bed, Layers, Sparkles, Bell, UserRound
} from 'lucide-react';
import axios from 'axios';
import aiService from '../../services/aiService';
import notificationService from '../../services/notificationService';
import AddressMapPicker from '../../components/landlord/AddressMapPicker';
import { splitAddress } from '../../utils/geocodeAddress';
import { toast } from 'react-hot-toast';
import { BUILDING_TYPES, getBuildingTypeLabel } from '../../utils/buildingType';

const Avatar = ({ src, size = 36 }) => (
    src ? (
        <img src={src} alt="" className="rounded-full object-cover" style={{ width: size, height: size }} />
    ) : (
        <div className="rounded-full flex items-center justify-center" style={{ width: size, height: size, backgroundColor: '#f3f3fe' }}>
            <UserRound style={{ color: '#2563eb', width: size * 0.55, height: size * 0.55 }} />
        </div>
    )
);

const TopAppBar = ({ unreadCount, user }) => (
    <header
        className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between px-4 md:px-6 z-30 border-b"
        style={{ backgroundColor: '#faf8ff', borderColor: '#c3c6d7' }}
    >
        <h2 className="text-[24px] font-semibold leading-8 text-[#191b23]">Tòa nhà & Phòng</h2>
        <div className="flex items-center gap-3">
            <Link to="/landlord/notifications" className="p-1.5 rounded-full hover:bg-[#f3f3fe] transition-all relative">
                <Bell style={{ color: '#434655', width: 20, height: 20 }} />
                {unreadCount > 0 && <span className="absolute top-1 right-1 w-2 h-2 rounded-full border-2" style={{ backgroundColor: '#ba1a1a', borderColor: '#faf8ff' }} />}
            </Link>
            <div className="h-8 w-px" style={{ backgroundColor: '#c3c6d7' }} />
            <div className="flex items-center gap-2">
                <Avatar src={user?.avatar_url} />
                <div className="hidden md:block leading-tight">
                    <p className="text-sm font-semibold text-[#191b23]">{user?.full_name || user?.fullName || 'Chủ nhà'}</p>
                    <p className="text-[11.5px] text-[#737686]">Chủ nhà</p>
                </div>
            </div>
        </div>
    </header>
);

/* ── Stat Card ── */
const StatCard = ({ icon, iconBg, label, value, subtitle }) => (
    <div
        className="rounded-[14px] p-4 flex flex-col justify-between border hover:border-[#2563eb]/30 transition-colors"
        style={{ backgroundColor: '#ffffff', borderColor: '#c3c6d7' }}
    >
        <div className="flex justify-between items-start">
            <span className="text-sm font-semibold text-[#434655]">{label}</span>
            <div
                className="w-10 h-10 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: iconBg }}
            >
                {icon}
            </div>
        </div>
        <div className="mt-2">
            <p className="text-[24px] font-semibold text-[#191b23] leading-7">{value}</p>
            {subtitle && <p className="text-[11.5px] text-[#737686] mt-1">{subtitle}</p>}
        </div>
    </div>
);

/* ── Filter Tab ── */
const FilterTab = ({ active, label, count, onClick }) => (
    <button
        onClick={onClick}
        className={`px-4 py-2 rounded-full text-sm font-semibold transition-all ${
            active
                ? 'bg-white text-[#191b23] shadow-sm'
                : 'text-[#434655] hover:bg-white/50'
        }`}
    >
        {label} {count !== undefined && <span className="ml-1 opacity-60">({count})</span>}
    </button>
);

/* ── Building Row ── */
const BuildingRow = ({ building, onEdit, onDelete, onView }) => (
    <tr
        className="border-b hover:bg-[#faf8ff] transition-colors cursor-pointer group"
        style={{ borderColor: '#c3c6d7' }}
        onClick={() => onView(building)}
    >
        <td className="px-6 py-4">
            <div className="flex items-center gap-3">
                <div
                    className="w-12 h-12 rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: '#f3f3fe' }}
                >
                    <Building2 style={{ color: '#004ac6', width: 20, height: 20 }} />
                </div>
                <div>
                    <p className="font-bold text-[#191b23]">{building.name}</p>
                    <p className="text-[11.5px] text-[#737686] flex items-center gap-1">
                        <MapPin style={{ width: 10, height: 10 }} />
                        {building.address}
                    </p>
                </div>
            </div>
        </td>
        <td className="px-6 py-4">
            <span className="px-3 py-1 rounded-full text-[11.5px] font-semibold bg-[#eff4ff] text-[#003b9e] capitalize">
                {getBuildingTypeLabel(building.type)}
            </span>
        </td>
        <td className="px-6 py-4">
            <span className="text-[14px] font-semibold text-[#191b23]">{building.total_floors || 1}</span>
            <span className="text-[11.5px] text-[#737686] ml-1">tầng</span>
        </td>
        <td className="px-6 py-4">
            <div className="flex flex-col gap-1">
                <span className="px-3 py-1 rounded-full text-[11.5px] font-semibold bg-[#eff4ff] text-[#003b9e] inline-flex w-fit">
                    {building.room_count || 0} phòng
                </span>
                <span className="text-[11px] text-[#737686]">
                    Trống: {building.available_count || 0} · Đã thuê: {building.occupied_count || 0}
                </span>
            </div>
        </td>
        <td className="px-6 py-4">
            <div className="flex flex-wrap gap-2">
                <span className="px-3 py-1 rounded-full text-[11.5px] font-semibold bg-[#dcfce7] text-[#16a34a]">
                    {building.occupied_count || 0} đã thuê
                </span>
                <span className="px-3 py-1 rounded-full text-[11.5px] font-semibold bg-[#fffbeb] text-[#f59e0b]">
                    {building.maintenance_count || 0} bảo trì
                </span>
            </div>
        </td>
        <td className="px-6 py-4 text-right">
            <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                    onClick={(e) => { e.stopPropagation(); onView(building); }}
                    className="p-2 rounded-lg hover:bg-[#f3f3fe] transition-colors"
                    title="Xem chi tiết"
                >
                    <Eye style={{ color: '#737686', width: 16, height: 16 }} />
                </button>
                <button
                    onClick={(e) => { e.stopPropagation(); onEdit(building); }}
                    className="p-2 rounded-lg hover:bg-[#f3f3fe] transition-colors"
                    title="Chỉnh sửa"
                >
                    <Pencil style={{ color: '#737686', width: 16, height: 16 }} />
                </button>
                <button
                    onClick={(e) => { e.stopPropagation(); onDelete(building); }}
                    className="p-2 rounded-lg hover:bg-red-50 transition-colors"
                    title="Xóa"
                >
                    <Archive style={{ color: '#ba1a1a', width: 16, height: 16 }} />
                </button>
            </div>
        </td>
    </tr>
);

/* ── Field Component ── */
const Field = ({ label, children }) => (
    <div>
        <label className="block text-[14px] font-semibold text-[#191b23] mb-2">{label}</label>
        {children}
    </div>
);

/* ── Modal ── */
const BuildingModal = ({
    isOpen, onClose, onSubmit, loading, editing,
    provinces, districts, wards,
    selProvince, selDistrict, selWard,
    setSelProvince, setSelDistrict, setSelWard,
    form, setForm, locLoading, onAI, aiLoading
}) => {
    if (!isOpen) return null;

    const inputCls = "w-full px-4 py-3 rounded-lg border text-[14px] focus:outline-none transition-all";
    const inputBorder = { borderColor: '#c3c6d7', backgroundColor: '#ffffff' };
    const selectStyle = {
        ...inputBorder,
        appearance: 'none',
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%236f7a74'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'%3E%3C/path%3E%3C/svg%3E")`,
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 12px center',
        backgroundSize: '16px',
        paddingRight: '40px'
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={onClose} />
            <div
                className="relative w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-[14px] bg-white shadow-xl"
                style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}
            >
                {/* Header */}
                <div
                    className="flex items-center justify-between px-6 py-4 border-b"
                    style={{ borderColor: '#c3c6d7', backgroundColor: '#faf8ff' }}
                >
                    <div>
                        <p className="text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">{editing ? 'Cập nhật' : 'Mới'}</p>
                        <h2 className="text-[20px] font-semibold text-[#191b23]">{editing ? 'Chỉnh sửa tòa nhà' : 'Thêm tòa nhà'}</h2>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-[#f3f3fe] rounded-lg transition-colors">
                        <X style={{ color: '#737686', width: 20, height: 20 }} />
                    </button>
                </div>

                {/* Body */}
                <form onSubmit={onSubmit} className="p-6 overflow-y-auto max-h-[calc(90vh-140px)] space-y-5">
                    <Field label="Tên tòa nhà">
                        <input
                            type="text"
                            required
                            className={inputCls}
                            style={inputBorder}
                            placeholder="VD: Trọ Xanh House 1"
                            value={form.name}
                            onChange={e => setForm({ ...form, name: e.target.value })}
                        />
                    </Field>

                    {/* Address */}
                    <div className="p-4 rounded-lg space-y-3" style={{ backgroundColor: '#faf8ff' }}>
                        <p className="text-[14px] font-semibold text-[#191b23] flex items-center gap-2">
                            <MapPin style={{ width: 14, height: 14, color: '#004ac6' }} />
                            Địa chỉ
                        </p>
                        {!editing && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <select
                                    className={inputCls}
                                    style={selectStyle}
                                    value={selProvince}
                                    onChange={e => setSelProvince(e.target.value)}
                                    required
                                >
                                    <option value="">Tỉnh/Thành</option>
                                    {provinces.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
                                </select>
                                <select
                                    className={inputCls}
                                    style={selectStyle}
                                    disabled={!selProvince}
                                    value={selDistrict}
                                    onChange={e => setSelDistrict(e.target.value)}
                                    required
                                >
                                    <option value="">Quận/Huyện</option>
                                    {districts.map(d => <option key={d.code} value={d.code}>{d.name}</option>)}
                                </select>
                                <select
                                    className={inputCls}
                                    style={selectStyle}
                                    disabled={!selDistrict}
                                    value={selWard}
                                    onChange={e => setSelWard(e.target.value)}
                                    required
                                >
                                    <option value="">Phường/Xã</option>
                                    {wards.map(w => <option key={w.code} value={w.code}>{w.name}</option>)}
                                </select>
                            </div>
                        )}
                        {locLoading && !editing && <p className="text-[11.5px] text-[#004ac6] font-semibold">Đang tải...</p>}
                        <input
                            type="text"
                            required
                            className={inputCls}
                            style={{ ...inputBorder, backgroundColor: '#ffffff' }}
                            placeholder={editing ? 'Địa chỉ đầy đủ...' : 'Số nhà, tên đường...'}
                            value={form.detailAddress}
                            onChange={e => setForm({ ...form, detailAddress: e.target.value })}
                        />
                    </div>

            <Field label="Vị trí bản đồ">
                        <AddressMapPicker
                            {...(editing ? splitAddress(form.detailAddress) : {
                                street: form.detailAddress,
                                ward: wards.find(w => w.code == selWard)?.name || '',
                                district: districts.find(d => d.code == selDistrict)?.name || '',
                                province: provinces.find(p => p.code == selProvince)?.name || '',
                            })}
                            keepPin={editing}
                            position={form.coordinates}
                            onChange={coordinates => setForm(prev => ({ ...prev, coordinates }))}
                        />
                    </Field>

                    <div className="grid grid-cols-2 gap-4">
                        <Field label="Loại hình">
                            <select
                                className={inputCls}
                                style={selectStyle}
                                value={form.type}
                                onChange={e => setForm({ ...form, type: e.target.value })}
                            >
                                {BUILDING_TYPES.map((t) => (
                                    <option key={t.value} value={t.value}>{t.label}</option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Số tầng">
                            <input
                                type="number"
                                min="1"
                                className={inputCls}
                                style={inputBorder}
                                value={form.totalFloors}
                                onChange={e => setForm({ ...form, totalFloors: parseInt(e.target.value) })}
                            />
                        </Field>
                    </div>

                    {/* Description with AI */}
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <label className="block text-[14px] font-semibold text-[#191b23]">Mô tả</label>
                            <button
                                type="button"
                                onClick={onAI}
                                disabled={aiLoading}
                                className="flex items-center gap-1 text-[#004ac6] text-[11.5px] font-semibold hover:underline disabled:opacity-50"
                            >
                                {aiLoading ? (
                                    <Loader style={{ width: 12, height: 12 }} className="animate-spin" />
                                ) : (
                                    <Sparkles style={{ width: 12, height: 12 }} />
                                )}
                                AI Gợi ý
                            </button>
                        </div>
                        <textarea
                            className={`${inputCls} resize-none`}
                            style={{ ...inputBorder, height: '100px' }}
                            placeholder="Mô tả về tòa nhà..."
                            value={form.description}
                            onChange={e => setForm({ ...form, description: e.target.value })}
                        />
                    </div>

                    {/* Footer */}
                    <div className="flex gap-3 pt-4 border-t" style={{ borderColor: '#c3c6d7' }}>
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 px-6 py-3 rounded-lg border font-semibold text-[#434655] hover:bg-[#f3f3fe] transition-colors"
                            style={{ borderColor: '#c3c6d7' }}
                        >
                            Hủy
                        </button>
                        <button
                            type="submit"
                            disabled={loading}
                            className="flex-1 px-6 py-3 rounded-lg text-white font-semibold hover:opacity-90 transition-all flex items-center justify-center gap-2"
                            style={{ backgroundColor: '#2563eb' }}
                        >
                            {loading ? (
                                <Loader style={{ width: 16, height: 16 }} className="animate-spin" />
                            ) : editing ? (
                                <Pencil style={{ width: 16, height: 16 }} />
                            ) : (
                                <Plus style={{ width: 16, height: 16 }} />
                            )}
                            {editing ? 'Lưu thay đổi' : 'Tạo tòa nhà'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

/* ── Main Component ── */
const PropertyList = () => {
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const { buildings, isLoading, isError, message } = useSelector(s => s.properties);
    const { user } = useSelector(s => s.auth);
    const [showModal, setShowModal] = useState(false);
    const [editingBuilding, setEditingBuilding] = useState(null);
    const [filter, setFilter] = useState('all');
    const [searchTerm, setSearchTerm] = useState('');
    const [viewMode, setViewMode] = useState('table');

    const [form, setForm] = useState({
        name: '', type: 'room', totalFloors: 1, description: '', detailAddress: '', coordinates: null
    });
    const [provinces, setProvinces] = useState([]);
    const [districts, setDistricts] = useState([]);
    const [wards, setWards] = useState([]);
    const [selProvince, setSelProvince] = useState('');
    const [selDistrict, setSelDistrict] = useState('');
    const [selWard, setSelWard] = useState('');
    const [locLoading, setLocLoading] = useState(false);
    const [aiLoading, setAiLoading] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);

    useEffect(() => {
        dispatch(getMyBuildings());
        return () => dispatch(reset());
    }, [dispatch]);

    useEffect(() => {
        notificationService.getNotifications()
            .then((list) => setUnreadCount((list || []).filter((n) => !n.is_read).length))
            .catch(() => {});
    }, []);

    useEffect(() => {
        axios.get('https://provinces.open-api.vn/api/?depth=1')
            .then(r => setProvinces(r.data))
            .catch(console.error);
    }, []);

    useEffect(() => {
        if (!selProvince) { setDistricts([]); setWards([]); return; }
        setLocLoading(true);
        axios.get(`https://provinces.open-api.vn/api/p/${selProvince}?depth=2`)
            .then(r => { setDistricts(r.data.districts); setSelDistrict(''); setWards([]); })
            .catch(console.error)
            .finally(() => setLocLoading(false));
    }, [selProvince]);

    useEffect(() => {
        if (!selDistrict) { setWards([]); return; }
        setLocLoading(true);
        axios.get(`https://provinces.open-api.vn/api/d/${selDistrict}?depth=2`)
            .then(r => { setWards(r.data.wards); setSelWard(''); })
            .catch(console.error)
            .finally(() => setLocLoading(false));
    }, [selDistrict]);

    const emptyForm = () => ({
        name: '', type: 'room', totalFloors: 1, description: '', detailAddress: '', coordinates: null
    });

    const closeModal = () => {
        setShowModal(false);
        setEditingBuilding(null);
        setForm(emptyForm());
        setSelProvince('');
        setSelDistrict('');
        setSelWard('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const address = editingBuilding
            ? form.detailAddress.trim()
            : [
                form.detailAddress.trim(),
                provinces.find(p => p.code == selProvince)?.name,
                districts.find(d => d.code == selDistrict)?.name,
                wards.find(w => w.code == selWard)?.name
            ].filter(Boolean).join(', ');
        if (!form.name.trim() || !address || (!editingBuilding && (!selProvince || !selDistrict || !selWard))) {
            toast.error(editingBuilding ? 'Vui lòng nhập tên và địa chỉ.' : 'Vui lòng nhập đầy đủ địa chỉ!');
            return;
        }
        const payload = {
            name: form.name.trim(),
            address,
            type: form.type,
            totalFloors: form.totalFloors,
            description: form.description,
            coordinates: form.coordinates
        };
        const action = editingBuilding
            ? updateBuilding({ buildingId: editingBuilding.building_id, buildingData: payload })
            : createBuilding(payload);
        const result = await dispatch(action);
        if (result.meta.requestStatus === 'fulfilled') {
            toast.success(editingBuilding ? 'Đã cập nhật tòa nhà.' : 'Đã tạo tòa nhà.');
            closeModal();
        } else {
            toast.error(result.payload || 'Không thể lưu tòa nhà.');
        }
    };

    const handleAI = async () => {
        if (!form.name || !form.detailAddress) { toast.error('Nhập tên và địa chỉ trước!'); return; }
        setAiLoading(true);
        try {
            const pName = provinces.find(p => p.code == selProvince)?.name || '';
            const dName = districts.find(d => d.code == selDistrict)?.name || '';
            const res = await aiService.generateDescription({
                title: form.name, price: 0, area: 0,
                location: `${form.detailAddress}, ${dName}, ${pName}`,
                amenities: [form.type], type: 'Tòa nhà'
            });
            if (res.description) setForm(prev => ({ ...prev, description: res.description }));
        } catch (e) {
            toast.error('Lỗi AI: ' + e.message);
        } finally {
            setAiLoading(false);
        }
    };

    const handleDelete = async (building) => {
        const confirmed = window.confirm(
            `Lưu trữ "${building.name}"? Tòa nhà sẽ không còn hiển thị trong danh sách nhưng dữ liệu lịch sử được giữ lại.`
        );
        if (!confirmed) return;
        const result = await dispatch(archiveBuilding(building.building_id));
        if (result.meta.requestStatus === 'fulfilled') toast.success('Đã lưu trữ tòa nhà.');
        else toast.error(result.payload || 'Không thể lưu trữ tòa nhà.');
    };

    const handleEdit = (building) => {
        setEditingBuilding(building);
        setForm({
            name: building.name || '',
            type: building.type || 'room',
            totalFloors: building.total_floors || 1,
            description: building.description || '',
            detailAddress: building.address || '',
            coordinates: building.coordinates || null
        });
        setShowModal(true);
    };

    const handleView = (building) => navigate(`/landlord/properties/${building.building_id}`);

    useEffect(() => {
        if (isError && message) toast.error(message);
    }, [isError, message]);
    const stats = {
        total: buildings.length,
        totalRooms: buildings.reduce((sum, b) => sum + Number(b.room_count || 0), 0),
        occupied: buildings.reduce((sum, b) => sum + Number(b.occupied_count || 0), 0),
        vacant: buildings.reduce((sum, b) => sum + Number(b.available_count || 0), 0),
        deposited: buildings.reduce((sum, b) => sum + Number(b.deposited_count || 0), 0),
        maintenance: buildings.reduce((sum, b) => sum + Number(b.maintenance_count || 0), 0),
    };

    const filteredBuildings = buildings.filter(b => {
        const matchesSearch = b.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            b.address?.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesFilter = filter === 'all' || b.type === filter;
        return matchesSearch && matchesFilter;
    });

    return (
        <div
            className="min-h-screen pb-20 pt-20"
            style={{
                backgroundColor: '#faf8ff',
                fontFamily: "'Be Vietnam Pro', sans-serif",
                paddingLeft: '24px',
                paddingRight: '24px',
                maxWidth: '1280px',
                margin: '0 auto'
            }}
        >
            <TopAppBar unreadCount={unreadCount} user={user} />
            {/* Header */}
            <div className="flex items-end justify-between mb-6 mt-2">
                <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#737686] mb-1">Bất động sản</p>
                    <h1 className="text-[24px] font-semibold text-[#191b23] leading-8">Tòa nhà & Phòng</h1>
                </div>
                <button
                    onClick={() => { setEditingBuilding(null); setForm(emptyForm()); setShowModal(true); }}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-semibold hover:opacity-90 transition-all"
                    style={{ backgroundColor: '#2563eb' }}
                >
                    <Plus style={{ width: 16, height: 16 }} />
                    Thêm tòa nhà
                </button>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                <StatCard
                    icon={<Building2 style={{ color: '#2563eb', width: 18, height: 18 }} />}
                    iconBg="#eff4ff"
                    label="Tổng tòa nhà"
                    value={stats.total}
                    subtitle="Đang quản lý"
                />
                <StatCard
                    icon={<Layers style={{ color: '#4f46e5', width: 18, height: 18 }} />}
                    iconBg="#eef2ff"
                    label="Tổng phòng"
                    value={stats.totalRooms}
                    subtitle="Phòng trọ"
                />
                <StatCard
                    icon={<Bed style={{ color: '#16a34a', width: 18, height: 18 }} />}
                    iconBg="#dcfce7"
                    label="Đã cho thuê"
                    value={stats.occupied}
                    subtitle="Đang hoạt động"
                />
                <StatCard
                    icon={<Home style={{ color: '#f59e0b', width: 18, height: 18 }} />}
                    iconBg="#fffbeb"
                    label="Còn trống"
                    value={stats.vacant}
                    subtitle="Sẵn sàng cho thuê"
                />
                <StatCard
                    icon={<Layers style={{ color: '#b45309', width: 18, height: 18 }} />}
                    iconBg="#fef3c7"
                    label="Đang bảo trì"
                    value={stats.maintenance}
                    subtitle="Tạm thời khóa phòng"
                />
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-1 p-1 rounded-full" style={{ backgroundColor: '#f3f3fe' }}>
                    <FilterTab label="Tất cả" active={filter === 'all'} onClick={() => setFilter('all')} count={buildings.length} />
                    <FilterTab label="Phòng trọ" active={filter === 'room'} onClick={() => setFilter('room')} />
                    <FilterTab label="Chung cư mini" active={filter === 'mini_apartment'} onClick={() => setFilter('mini_apartment')} />
                    <FilterTab label="Căn hộ chung cư" active={filter === 'apartment'} onClick={() => setFilter('apartment')} />
                    <FilterTab label="Nhà nguyên căn" active={filter === 'house'} onClick={() => setFilter('house')} />
                </div>
                <div className="flex items-center gap-3">
                    {/* Search */}
                    <div className="relative">
                        <Search style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 16, height: 16, color: '#737686' }} />
                        <input
                            type="text"
                            placeholder="Tìm kiếm..."
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            className="pl-10 pr-4 py-2 rounded-lg border text-sm focus:outline-none transition-all"
                            style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff', width: 200 }}
                        />
                    </div>
                    {/* View Toggle */}
                    <div className="flex items-center rounded-lg border overflow-hidden" style={{ borderColor: '#c3c6d7' }}>
                        <button
                            onClick={() => setViewMode('table')}
                            className={`p-2 transition-colors ${viewMode === 'table' ? 'text-white' : 'bg-white text-[#737686] hover:bg-[#f3f3fe]'}`}
                            style={viewMode === 'table' ? { backgroundColor: '#2563eb' } : {}}
                        >
                            <List style={{ width: 16, height: 16 }} />
                        </button>
                        <button
                            onClick={() => setViewMode('grid')}
                            className={`p-2 transition-colors ${viewMode === 'grid' ? 'text-white' : 'bg-white text-[#737686] hover:bg-[#f3f3fe]'}`}
                            style={viewMode === 'grid' ? { backgroundColor: '#2563eb' } : {}}
                        >
                            <Grid3x3 style={{ width: 16, height: 16 }} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Content */}
            {isLoading ? (
                <div className="flex justify-center py-20">
                    <Loader style={{ width: 24, height: 24 }} className="animate-spin text-[#c3c6d7]" />
                </div>
            ) : filteredBuildings.length === 0 ? (
                <div
                    className="flex flex-col items-center justify-center py-20 rounded-[14px] border border-dashed cursor-pointer hover:border-[#004ac6]/30 transition-colors"
                    style={{ borderColor: '#c3c6d7' }}
                    onClick={() => { setEditingBuilding(null); setForm(emptyForm()); setShowModal(true); }}
                >
                    <div
                        className="w-16 h-16 rounded-full flex items-center justify-center mb-4"
                        style={{ backgroundColor: '#f3f3fe' }}
                    >
                        <House style={{ width: 28, height: 28, color: '#c3c6d7' }} />
                    </div>
                    <p className="text-[14px] font-semibold text-[#737686]">Chưa có tòa nhà nào</p>
                    <p className="text-[11.5px] text-[#737686] mt-1">Bấm để thêm tòa nhà đầu tiên</p>
                </div>
            ) : (
                viewMode === 'grid' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                        {filteredBuildings.map(building => (
                            <div key={building.building_id} className="rounded-[14px] border bg-white p-5 hover:border-[#004ac6]/40 transition-colors">
                                <div className="flex items-start justify-between gap-3">
                                    <button onClick={() => handleView(building)} className="flex items-start gap-3 text-left min-w-0">
                                        <div className="w-11 h-11 shrink-0 rounded-lg flex items-center justify-center" style={{ backgroundColor: '#f3f3fe' }}>
                                            <Building2 style={{ color: '#004ac6', width: 20, height: 20 }} />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-bold text-[#191b23] truncate">{building.name}</p>
                                            <p className="text-[11.5px] text-[#737686] flex items-start gap-1 mt-1"><MapPin className="shrink-0 mt-0.5" style={{ width: 11, height: 11 }} /> <span className="line-clamp-2">{building.address}</span></p>
                                        </div>
                                    </button>
                                    <div className="flex shrink-0 gap-1">
                                        <button onClick={() => handleEdit(building)} className="p-2 rounded-lg hover:bg-[#f3f3fe]" title="Chỉnh sửa"><Pencil style={{ color: '#737686', width: 16, height: 16 }} /></button>
                                        <button onClick={() => handleDelete(building)} className="p-2 rounded-lg hover:bg-red-50" title="Lưu trữ"><Archive style={{ color: '#ba1a1a', width: 16, height: 16 }} /></button>
                                    </div>
                                </div>
                                <div className="flex items-center justify-between mt-5 pt-4 border-t" style={{ borderColor: '#c3c6d7' }}>
                                    <span className="text-[12px] font-semibold text-[#003b9e]">{building.room_count || 0} phòng</span>
                                    <span className="text-[12px] text-[#737686]">{building.total_floors || 1} tầng</span>
                                    <span className="text-[12px] text-[#16a34a]">{building.occupied_count || 0} thuê</span>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                <div className="rounded-[14px] overflow-x-auto border" style={{ backgroundColor: '#ffffff', borderColor: '#c3c6d7' }}>
                    <table className="w-full min-w-[850px] text-left">
                        <thead style={{ backgroundColor: '#f8fafc' }}>
                            <tr className="border-b" style={{ borderColor: '#c3c6d7' }}>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Tòa nhà</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Loại hình</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Số tầng</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Phòng</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">Trạng thái</th>
                                <th className="px-6 py-3 text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider text-right">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y" style={{ borderColor: '#c3c6d7' }}>
                            {filteredBuildings.map(building => <BuildingRow key={building.building_id} building={building} onEdit={handleEdit} onDelete={handleDelete} onView={handleView} />)}
                        </tbody>
                    </table>
                </div>
                )
            )}

            {/* FAB */}
            <button
                onClick={() => { setEditingBuilding(null); setForm(emptyForm()); setShowModal(true); }}
                className="fixed bottom-6 right-6 w-14 h-14 rounded-full flex items-center justify-center shadow-lg hover:scale-105 transition-transform z-50"
                style={{ backgroundColor: '#2563eb', color: 'white' }}
            >
                <Plus style={{ width: 28, height: 28 }} />
            </button>

            {/* Modal */}
            <BuildingModal
                isOpen={showModal}
                onClose={closeModal}
                onSubmit={handleSubmit}
                loading={isLoading}
                editing={Boolean(editingBuilding)}
                provinces={provinces}
                districts={districts}
                wards={wards}
                selProvince={selProvince}
                selDistrict={selDistrict}
                selWard={selWard}
                setSelProvince={setSelProvince}
                setSelDistrict={setSelDistrict}
                setSelWard={setSelWard}
                form={form}
                setForm={setForm}
                locLoading={locLoading}
                onAI={handleAI}
                aiLoading={aiLoading}
            />
        </div>
    );
};

export default PropertyList;
