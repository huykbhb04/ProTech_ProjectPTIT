import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import VehicleRuleFields from '../../components/landlord/VehicleRuleFields';
import { getBuilding, getRooms, createRoom, updateRoom, deleteRoom, getRoomDetails, updateBuilding, reset } from '../../features/properties/propertySlice';
import propertyService from '../../services/propertyService';
import listingService from '../../services/listingService';
import aiService from '../../services/aiService';
import notificationService from '../../services/notificationService';
import AiPriceSuggestionWidget from '../../components/ai/AiPriceSuggestionWidget';
import CreateListingModal from '../../components/landlord/CreateListingModal';
import { extractFromDescription } from '../../utils/descriptionExtractor';
import { BUILDING_TYPES, getBuildingTypeLabel } from '../../utils/buildingType';
import {
    Building2,
    MapPin,
    Plus,
    ArrowLeft,
    X,
    Image as ImageIcon,
    ExternalLink,
    CircleAlert,
    CircleCheck,
    Loader,
    Tv,
    Bed as BedIcon,
    Wind,
    Refrigerator,
    Table as TableIcon,
    Trash2,
    FileText,
    Video,
    Globe,
    Wrench,
    Check,
    Zap,
    Droplets,
    CircleDollarSign,
    Sparkles,
    RefreshCw,
    Bell,
    UserRound,
    Search,
    ChevronRight,
    DoorOpen,
    UserCheck,
    Grid3x3,
    Rows3,
    Pencil
} from 'lucide-react';
import LocationPicker from '../../components/LocationPicker';
import AddressMapPicker from '../../components/landlord/AddressMapPicker';
import { splitAddress } from '../../utils/geocodeAddress';

const ROOM_STATUS_META = {
    available: { label: 'Phòng trống', bg: 'rgba(199,211,253,0.5)', color: '#515d81', icon: DoorOpen },
    occupied: { label: 'Đang thuê', bg: 'rgba(37,99,235,0.1)', color: '#004ac6', icon: UserCheck },
    maintenance: { label: 'Đang bảo trì', bg: 'rgba(255,219,205,0.7)', color: '#943700', icon: Wrench },
    deposited: { label: 'Đã đặt cọc', bg: 'rgba(180,197,255,0.5)', color: '#004ac6', icon: CircleCheck },
};

const roomTypeLabel = (room) => {
    if (room.bedrooms !== null && room.bedrooms !== undefined && room.bedrooms !== '') {
        return Number(room.bedrooms) === 0 ? 'Studio' : `${room.bedrooms}PN`;
    }
    return room.furniture_level || 'Phòng trọ';
};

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

const AMENITIES_LIST = [
    { id: 'fridge', name: 'Tủ lạnh', icon: Refrigerator },
    { id: 'air_conditioner', name: 'Điều hòa', icon: Wind },
    { id: 'washing_machine', name: 'Máy giặt', icon: Loader },
    { id: 'television', name: 'Tivi', icon: Tv },
    { id: 'bed', name: 'Giường', icon: BedIcon },
    { id: 'wardrobe', name: 'Tủ quần áo', icon: FileText },
    { id: 'table', name: 'Bàn', icon: TableIcon },
];

// Thêm ảnh minh họa cho tiện ích ở chế độ chỉnh sửa phòng
const AIAmenityVerifier = ({ onVerified }) => {
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState('');

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        setUploading(true);
        setError('');
        try {
            const uploadRes = await propertyService.uploadImage(file);
            onVerified(uploadRes.url);
        } catch (err) {
            console.error(err);
            setError('Tải ảnh thất bại');
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="mt-2">
            <label className="flex items-center justify-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 rounded-xl text-[10px] font-black uppercase tracking-widest cursor-pointer hover:bg-indigo-100 transition shadow-sm border border-indigo-100">
                {uploading ? (
                    <>
                        <Loader size={14} className="animate-spin" />
                        Đang tải ảnh...
                    </>
                ) : (
                    <>
                        <ImageIcon size={14} />
                        Thêm ảnh
                    </>
                )}
                <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} disabled={uploading} />
            </label>
            {error && <p className="mt-1 text-[9px] text-red-500 font-bold">{error}</p>}
        </div>
    );
};


const RoomListingTab = ({ room }) => {
    const navigate = useNavigate();
    const [listing, setListing] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let active = true;
        const fetchListing = async () => {
            try {
                const data = await listingService.getListingByRoom(room.room_id);
                if (active) setListing(data);
            } catch (err) {
                console.error(err);
            } finally {
                if (active) setLoading(false);
            }
        };
        fetchListing();
        return () => { active = false; };
    }, [room.room_id]);

    // Tạo/sửa tin đăng được giao hẳn cho trang EditListing (logic trạng thái/gia hạn đúng và duy nhất ở đó).
    const goToEditListing = () => navigate(`/landlord/listings/${listing ? 'edit' : 'create'}/${room.room_id}`);

    if (loading) return <div className="text-center py-10">Đang tải...</div>;

    const statusLabel = {
        active: 'Đang hiển thị',
        paused: 'Đã tạm dừng - chưa trả phí hiển thị',
        hidden: 'Bị tạm ẩn',
        locked: 'Bị khóa do kiểm duyệt',
        closed: 'Đã đóng',
    }[listing?.status] || listing?.status;
    const statusClass = listing?.status === 'active'
        ? 'bg-green-100 text-green-700 border-green-200'
        : listing?.status === 'paused'
            ? 'bg-yellow-100 text-yellow-700 border-yellow-200'
            : 'bg-red-100 text-red-700 border-red-200';

    return (
        <div className="space-y-6">
            {!listing ? (
                <div className="bg-white p-8 rounded-2xl border-2 border-dashed border-gray-200 text-center flex flex-col items-center">
                    <Globe size={48} className="text-gray-300 mb-4" />
                    <h3 className="text-lg font-bold text-gray-800">Phòng này chưa được đăng tin</h3>
                    <p className="text-sm text-gray-500 max-w-xs mt-2 mb-6">Đăng tin để người dùng có thể tìm thấy và thuê phòng này trên ứng dụng.</p>
                    <button
                        onClick={goToEditListing}
                        className="bg-indigo-600 text-white px-6 py-3 rounded-xl font-bold text-sm shadow-lg hover:bg-indigo-700 transition flex items-center gap-2"
                    >
                        <Plus size={16} /> Tạo tin đăng
                    </button>
                </div>
            ) : (
                <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
                    <div className="p-6">
                        <div className="flex justify-between items-start mb-6">
                            <div>
                                <h3 className="text-xl font-black text-gray-900">{listing.title}</h3>
                                <div className="flex items-center gap-4 mt-2">
                                    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${statusClass}`}>
                                        {statusLabel}
                                    </span>
                                    <span className="text-xs text-gray-400 flex items-center gap-1">
                                        👁️ {listing.views || 0} lượt xem
                                    </span>
                                </div>
                            </div>
                            <button onClick={goToEditListing} className="p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-600" title="Chỉnh sửa / Gia hạn tin đăng">
                                <Wrench size={18} />
                            </button>
                        </div>

                        <div className="grid md:grid-cols-2 gap-6 p-4 bg-gray-50 rounded-2xl mb-6">
                            <div>
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Giá thuê hàng tháng</p>
                                <p className="text-xl font-black text-indigo-600">
                                    {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(listing.rent_price)}
                                </p>
                            </div>
                            <div>
                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Tiền đặt cọc</p>
                                <p className="text-xl font-black text-gray-800">
                                    {new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(listing.deposit_amount)}
                                </p>
                            </div>
                        </div>

                        <div className="mb-6">
                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Nội dung mô tả</p>
                            <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-wrap">{listing.description}</p>
                        </div>

                        <div>
                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-4">Các tiện ích có sẵn</p>
                            <div className="flex flex-wrap gap-2">
                                {(() => {
                                    const amenities = typeof listing.amenities === 'string' ? JSON.parse(listing.amenities) : (listing.amenities || {});
                                    return AMENITIES_LIST.filter(a => amenities[a.id]).map(amenity => (
                                        <div key={amenity.id} className="flex items-center gap-2 px-3 py-1.5 bg-white border border-gray-100 rounded-xl shadow-sm">
                                            <amenity.icon size={14} className="text-indigo-600" />
                                            <span className="text-[10px] font-black uppercase text-gray-700">{amenity.name}</span>
                                            {amenities[amenity.id].verified && <CircleCheck size={10} className="text-green-500" />}
                                        </div>
                                    ));
                                })()}
                            </div>
                        </div>
                    </div>

                    <div className={`p-4 flex justify-between items-center ${listing.status === 'active' ? 'bg-indigo-50' : 'bg-amber-50'}`}>
                        <span className={`text-xs font-bold ${listing.status === 'active' ? 'text-indigo-700' : 'text-amber-700'}`}>
                            {listing.status === 'active'
                                ? 'Tin đăng của bạn đang hoạt động trên hệ thống Smart PropTech.'
                                : 'Tin chưa hiển thị trên hệ thống. Vào trang chỉnh sửa để gia hạn và kích hoạt.'}
                        </span>
                        <button onClick={goToEditListing} className={`font-black text-[10px] uppercase tracking-widest flex items-center gap-1 ${listing.status === 'active' ? 'text-indigo-600 hover:text-indigo-800' : 'text-amber-700 hover:text-amber-900'}`}>
                            {listing.status === 'active' ? 'Xem / Chỉnh sửa' : 'Gia hạn ngay'} <ExternalLink size={14} />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

const formatVnd = (value) => new Intl.NumberFormat('vi-VN').format(Number(value || 0));

const RoomCard = ({ room, onClick, onEdit, onPostListing }) => {
    const meta = ROOM_STATUS_META[room.status] || ROOM_STATUS_META.available;
    return (
        <article
            onClick={onClick}
            className="rounded-[14px] border p-6 flex flex-col justify-between cursor-pointer transition-colors hover:border-[#2563eb]/60"
            style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}
        >
            <div>
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3 className="text-[20px] font-semibold text-[#191b23]">P.{room.room_number}</h3>
                        <p className="text-sm text-[#737686]">Tầng {room.floor}</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold" style={{ backgroundColor: meta.bg, color: meta.color }}>
                        {meta.label}
                    </span>
                </div>
                <div className="mt-4 pt-4 border-t space-y-2.5" style={{ borderColor: 'rgba(195,198,215,0.5)' }}>
                    <div className="flex items-center justify-between text-sm">
                        <span className="text-[#737686]">Loại & Diện tích</span>
                        <span className="font-medium text-[#191b23]">{roomTypeLabel(room)} • {room.area} m²</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                        <span className="text-[#737686]">Giá thuê</span>
                        <span className="font-bold" style={{ color: '#004ac6' }}>{formatVnd(room.base_price)} đ/tháng</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                        <span className="text-[#737686]">Khách thuê</span>
                        {room.tenant_name ? (
                            <span className="font-medium text-[#191b23] text-right">{room.tenant_name}{room.tenant_phone ? ` - ${room.tenant_phone}` : ''}</span>
                        ) : (
                            <span className="text-[#737686] italic">Chưa có khách thuê</span>
                        )}
                    </div>
                </div>
            </div>

            <div className="mt-5 pt-4 border-t flex items-center gap-2" style={{ borderColor: 'rgba(195,198,215,0.5)' }}>
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onClick(); }}
                    className="flex-1 py-2 px-3 rounded-lg font-semibold text-sm hover:bg-[#f3f3fe] transition-colors"
                    style={{ backgroundColor: '#f3f3fe', color: '#191b23' }}
                >
                    Xem chi tiết
                </button>
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onEdit(); }}
                    className="py-2 px-3 rounded-lg border font-semibold text-sm text-[#434655] hover:bg-[#f3f3fe] transition-colors"
                    style={{ borderColor: '#c3c6d7' }}
                >
                    Chỉnh sửa
                </button>
                {room.status === 'available' && onPostListing && (
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onPostListing(room); }}
                        className="p-2 rounded-lg hover:bg-[#f3f3fe] transition-colors"
                        title="Đăng tin cho phòng này"
                    >
                        <Plus size={18} style={{ color: '#16a34a' }} />
                    </button>
                )}
            </div>
        </article>
    );
};

const RoomTableRow = ({ room, onClick, onEdit }) => {
    const meta = ROOM_STATUS_META[room.status] || ROOM_STATUS_META.available;
    return (
        <tr className="hover:bg-[#f3f3fe]/60 transition-colors">
            <td className="py-4 px-6 font-bold text-[#191b23]">
                P.{room.room_number}
                <span className="font-normal text-[#737686] block text-[12px]">Tầng {room.floor}</span>
            </td>
            <td className="py-4 px-6 text-sm text-[#191b23]">{roomTypeLabel(room)} • {room.area} m²</td>
            <td className="py-4 px-6 text-sm font-bold" style={{ color: '#004ac6' }}>{formatVnd(room.base_price)} đ/tháng</td>
            <td className="py-4 px-6 text-sm">
                {room.tenant_name ? (
                    <span className="text-[#191b23]">{room.tenant_name}{room.tenant_phone ? ` - ${room.tenant_phone}` : ''}</span>
                ) : (
                    <span className="text-[#737686] italic">Chưa có khách thuê</span>
                )}
            </td>
            <td className="py-4 px-6">
                <span className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold" style={{ backgroundColor: meta.bg, color: meta.color }}>
                    {meta.label}
                </span>
            </td>
            <td className="py-4 px-6 text-right space-x-3">
                <button onClick={onClick} className="font-semibold text-sm hover:underline" style={{ color: '#004ac6' }}>Xem chi tiết</button>
                <button onClick={onEdit} className="font-semibold text-sm text-[#434655] hover:text-[#191b23]">Chỉnh sửa</button>
            </td>
        </tr>
    );
};


const RoomDetailModal = ({ room, onClose, onUpdate, initialEdit = false, onPostListing }) => {
    const dispatch = useDispatch();
    const { currentRoomDetails, currentBuilding } = useSelector((state) => state.properties);
    const [activeTab, setActiveTab] = useState('overview'); // overview, tenant, assets, images

    useEffect(() => {
        dispatch(getRoomDetails(room.room_id));
    }, [dispatch, room.room_id]);

    const parsedRoomAmenities = (() => {
        try {
            if (typeof room.amenities === 'string') return JSON.parse(room.amenities);
            if (typeof room.amenities === 'object' && room.amenities !== null) return room.amenities;
        } catch (e) {}
        return {};
    })();

    const parsedRoomImages = (() => {
        try {
            if (Array.isArray(room.images)) return room.images;
            if (typeof room.images === 'string') return JSON.parse(room.images);
        } catch (e) {}
        return [];
    })();

    const [images, setImages] = useState(parsedRoomImages);
    const [newImageUrl, setNewImageUrl] = useState('');
    const [isUploading, setIsUploading] = useState(false);
    const [showUrlInput, setShowUrlInput] = useState(false);
    const [isEditing, setIsEditing] = useState(initialEdit);
    const [isSaving, setIsSaving] = useState(false);
    const [showMoreRoomSpecs, setShowMoreRoomSpecs] = useState(false);
    const [extractedDescData, setExtractedDescData] = useState({});
    const [editForm, setEditForm] = useState({
        roomNumber: room.room_number || '',
        status: (room.status === 'available' || room.status === 'maintenance') ? room.status : 'available',
        floor: room.floor || 1,
        area: room.area || 20,
        basePrice: room.base_price || 0,
        electricityPrice: room.electricity_price || 0,
        waterPrice: room.water_price || 0,
        servicePrice: room.service_price || 0,
        description: room.description || '',
        images: parsedRoomImages,
        amenities: parsedRoomAmenities,
        has_ac: room.has_ac !== undefined && room.has_ac !== null ? (room.has_ac ? 1 : 0) : (parsedRoomAmenities?.air_conditioner ? 1 : 0),
        has_water_heater: room.has_water_heater !== undefined && room.has_water_heater !== null ? (room.has_water_heater ? 1 : 0) : (parsedRoomAmenities?.water_heater ? 1 : 0),
        has_parking: room.has_parking !== undefined && room.has_parking !== null ? (room.has_parking ? 1 : 0) : (parsedRoomAmenities?.parking ? 1 : 0),
        has_wifi: room.has_wifi !== undefined && room.has_wifi !== null ? (room.has_wifi ? 1 : 0) : (parsedRoomAmenities?.wifi ? 1 : 0),
        has_balcony: room.has_balcony !== undefined && room.has_balcony !== null ? (room.has_balcony ? 1 : 0) : 0,
        has_private_bathroom: room.has_private_bathroom !== undefined && room.has_private_bathroom !== null ? (room.has_private_bathroom ? 1 : 0) : 0,
        has_elevator: room.has_elevator !== undefined && room.has_elevator !== null ? (room.has_elevator ? 1 : 0) : (currentBuilding?.has_elevator ? 1 : 0),
        has_window: room.has_window !== undefined && room.has_window !== null ? (room.has_window ? 1 : 0) : 0,
        has_fingerprint: room.has_fingerprint ? 1 : 0,
        has_loft: room.has_loft ? 1 : 0,
        free_hours: room.free_hours ? 1 : 0,
        has_washing_machine: room.has_washing_machine ? 1 : (parsedRoomAmenities?.washing_machine ? 1 : 0),
        has_fridge: room.has_fridge ? 1 : (parsedRoomAmenities?.fridge ? 1 : 0),
        alley_type: room.alley_type || 'unknown',
        bedrooms: room.bedrooms ?? '',
        bathrooms: room.bathrooms ?? '',
        max_occupants: room.max_occupants ?? '',
        max_vehicles: room.max_vehicles ?? '',
        allow_electric_vehicle: room.allow_electric_vehicle ?? '',
        furniture_level: room.furniture_level || 'Nội thất cơ bản'
    });

    useEffect(() => {
        if (currentRoomDetails && currentRoomDetails.room_id === room.room_id && !isEditing) {
            const curAmenities = (() => {
                try {
                    if (typeof currentRoomDetails.amenities === 'string') return JSON.parse(currentRoomDetails.amenities);
                    if (typeof currentRoomDetails.amenities === 'object' && currentRoomDetails.amenities !== null) return currentRoomDetails.amenities;
                } catch (e) {}
                return {};
            })();
            const curImages = (() => {
                try {
                    if (Array.isArray(currentRoomDetails.images)) return currentRoomDetails.images;
                    if (typeof currentRoomDetails.images === 'string') return JSON.parse(currentRoomDetails.images);
                } catch (e) {}
                return [];
            })();

            setEditForm(prev => ({
                ...prev,
                roomNumber: currentRoomDetails.room_number ?? prev.roomNumber,
                floor: currentRoomDetails.floor ?? prev.floor,
                area: currentRoomDetails.area ?? prev.area,
                basePrice: currentRoomDetails.base_price ?? prev.basePrice,
                electricityPrice: currentRoomDetails.electricity_price ?? prev.electricityPrice,
                waterPrice: currentRoomDetails.water_price ?? prev.waterPrice,
                servicePrice: currentRoomDetails.service_price ?? prev.servicePrice,
                description: currentRoomDetails.description ?? prev.description,
                images: curImages.length ? curImages : prev.images,
                amenities: Object.keys(curAmenities).length ? curAmenities : prev.amenities,
                has_ac: currentRoomDetails.has_ac !== undefined && currentRoomDetails.has_ac !== null ? (currentRoomDetails.has_ac ? 1 : 0) : prev.has_ac,
                has_water_heater: currentRoomDetails.has_water_heater !== undefined && currentRoomDetails.has_water_heater !== null ? (currentRoomDetails.has_water_heater ? 1 : 0) : prev.has_water_heater,
                has_parking: currentRoomDetails.has_parking !== undefined && currentRoomDetails.has_parking !== null ? (currentRoomDetails.has_parking ? 1 : 0) : prev.has_parking,
                has_wifi: currentRoomDetails.has_wifi !== undefined && currentRoomDetails.has_wifi !== null ? (currentRoomDetails.has_wifi ? 1 : 0) : prev.has_wifi,
                has_balcony: currentRoomDetails.has_balcony !== undefined && currentRoomDetails.has_balcony !== null ? (currentRoomDetails.has_balcony ? 1 : 0) : prev.has_balcony,
                has_private_bathroom: currentRoomDetails.has_private_bathroom !== undefined && currentRoomDetails.has_private_bathroom !== null ? (currentRoomDetails.has_private_bathroom ? 1 : 0) : prev.has_private_bathroom,
                has_elevator: currentRoomDetails.has_elevator !== undefined && currentRoomDetails.has_elevator !== null ? (currentRoomDetails.has_elevator ? 1 : 0) : (currentBuilding?.has_elevator ? 1 : prev.has_elevator),
                has_window: currentRoomDetails.has_window !== undefined && currentRoomDetails.has_window !== null ? (currentRoomDetails.has_window ? 1 : 0) : prev.has_window,
                bedrooms: currentRoomDetails.bedrooms ?? prev.bedrooms,
                bathrooms: currentRoomDetails.bathrooms ?? prev.bathrooms,
                max_occupants: currentRoomDetails.max_occupants ?? prev.max_occupants,
                max_vehicles: currentRoomDetails.max_vehicles ?? prev.max_vehicles,
                allow_electric_vehicle: currentRoomDetails.allow_electric_vehicle ?? prev.allow_electric_vehicle,
                furniture_level: currentRoomDetails.furniture_level || prev.furniture_level
            }));
            if (curImages.length) {
                setImages(curImages);
            }
        }
    }, [currentRoomDetails, room.room_id, isEditing]);

    const handleSaveEdit = async () => {
        if (room.status !== 'occupied') {
            if (editForm.electricityPrice <= 0) {
                alert('Giá điện phải lớn hơn 0đ/kWh');
                return;
            }
            if (editForm.waterPrice <= 0) {
                alert('Giá nước phải lớn hơn 0đ');
                return;
            }
        }
        setIsSaving(true);
        try {
            // Phòng đang có người thuê: server chỉ cho sửa mô tả, tiện nghi và hình ảnh.
            const payload = room.status === 'occupied'
                ? { description: editForm.description, amenities: editForm.amenities, images: editForm.images, max_occupants: editForm.max_occupants, max_vehicles: editForm.max_vehicles, allow_electric_vehicle: editForm.allow_electric_vehicle }
                : { ...editForm, ...(room.status === 'available' || room.status === 'maintenance' ? {} : { status: undefined }) };
            await onUpdate(room.room_id, payload);
            await dispatch(getRoomDetails(room.room_id));
            setIsEditing(false);
            alert('Cập nhật thông tin phòng thành công');
        } catch (err) {
            alert('Lỗi khi cập nhật phòng');
        } finally {
            setIsSaving(false);
        }
    };

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        setIsUploading(true);
        try {
            const data = await propertyService.uploadImage(file);
            setNewImageUrl(data.url);

            if (isEditing) {
                setEditForm(prev => ({
                    ...prev,
                    images: [...prev.images, data.url]
                }));
            } else {
                const updatedImages = [...images, data.url];
                setImages(updatedImages);
                onUpdate(room.room_id, { images: updatedImages });
            }
            setNewImageUrl('');
            setShowUrlInput(false);
        } catch (error) {
            console.error("Upload failed", error);
            alert("Upload thất bại!");
        } finally {
            setIsUploading(false);
        }
    };

    const handleAddImage = () => {
        if (!newImageUrl) return;
        if (isEditing) {
            setEditForm(prev => ({
                ...prev,
                images: [...prev.images, newImageUrl]
            }));
        } else {
            const updatedImages = [...images, newImageUrl];
            setImages(updatedImages);
            onUpdate(room.room_id, { images: updatedImages });
        }
        setNewImageUrl('');
        setShowUrlInput(false);
    };

    const handleDeleteImage = (imageUrl) => {
        if (isEditing) {
            setEditForm(prev => ({
                ...prev,
                images: prev.images.filter(img => img !== imageUrl)
            }));
        } else {
            const updatedImages = images.filter(img => img !== imageUrl);
            setImages(updatedImages);
            onUpdate(room.room_id, { images: updatedImages });
        }
    };

    const handleDeleteRoom = async () => {
        if (room.status === 'occupied') {
            alert('Không thể xóa phòng đang có người thuê!');
            return;
        }

        if (window.confirm(`Bạn có chắc chắn muốn xóa phòng ${room.room_number} không? Thao tác này không thể hoàn tác.`)) {
            try {
                await dispatch(deleteRoom(room.room_id)).unwrap();
                alert('Đã xóa phòng thành công');
                onClose();
                dispatch(getRooms(room.building_id)); // Refresh list
            } catch (err) {
                alert(err || 'Lỗi khi xóa phòng');
            }
        }
    };

    // Helper to get nested data safely
    const details = currentRoomDetails && currentRoomDetails.room_id === room.room_id ? currentRoomDetails : room;
    // `room` is a snapshot from when the modal opened; prefer the freshly-fetched status so it
    // reflects a status change saved during this same modal session.
    const displayStatus = details.status || room.status;

    const statusMeta = ROOM_STATUS_META[displayStatus] || ROOM_STATUS_META.available;
    const StatusIcon = statusMeta.icon;

    if (isEditing) {
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(12,26,58,0.5)' }}>
                <div className="relative w-full max-w-5xl max-h-[92vh] rounded-[20px] bg-white shadow-xl flex flex-col overflow-hidden" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
                    {/* Header */}
                    <div className="flex items-center justify-between px-6 py-4 border-b shrink-0" style={{ borderColor: '#c3c6d7', backgroundColor: '#faf8ff' }}>
                        <div>
                            <p className="text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">{currentBuilding?.name || room.building_name || 'Tòa nhà'}</p>
                            <h2 className="text-[20px] font-semibold text-[#191b23]">Chỉnh sửa phòng {room.room_number}</h2>
                        </div>
                        <button type="button" onClick={() => setIsEditing(false)} className="p-2 hover:bg-[#f3f3fe] rounded-lg transition-colors">
                            <X style={{ color: '#737686', width: 20, height: 20 }} />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto">
                        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                            {/* LEFT COLUMN */}
                            <div className="lg:col-span-7 space-y-6">
                                {/* Card: Thông tin cơ bản */}
                                <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                    <div className="flex items-center gap-2.5 mb-5 pb-4 border-b" style={{ borderColor: '#c3c6d7' }}>
                                        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: '#dbe1ff' }}>
                                            <Building2 style={{ color: '#004ac6', width: 18, height: 18 }} />
                                        </div>
                                        <div>
                                            <h3 className="text-[15px] font-semibold text-[#191b23]">Thông tin cơ bản</h3>
                                            <p className="text-[12px] text-[#737686]">Số phòng, tầng và diện tích</p>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-5 mb-5">
                                        <div>
                                            <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Số phòng</label>
                                            <input
                                                type="text" required placeholder="P.101"
                                                className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                style={{ borderColor: '#c3c6d7' }}
                                                value={editForm.roomNumber}
                                                onChange={(e) => setEditForm({ ...editForm, roomNumber: e.target.value })}
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Tầng</label>
                                                <input
                                                    type="number" required
                                                    className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                    style={{ borderColor: '#c3c6d7' }}
                                                    value={editForm.floor || ''}
                                                    onChange={(e) => setEditForm({ ...editForm, floor: parseInt(e.target.value) || 0 })}
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Diện tích</label>
                                                <input
                                                    type="number" required
                                                    className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                    style={{ borderColor: '#c3c6d7' }}
                                                    value={editForm.area || ''}
                                                    onChange={(e) => setEditForm({ ...editForm, area: parseFloat(e.target.value) || 0 })}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Thông tin cấu trúc thích ứng theo loại hình BĐS */}
                                    <div className="rounded-lg p-4 space-y-4" style={{ backgroundColor: '#f3f3fe' }}>
                                        <div className="flex items-center justify-between">
                                            <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[#434655]">
                                                Đặc trưng phòng · {getBuildingTypeLabel(currentBuilding?.type)}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setShowMoreRoomSpecs(!showMoreRoomSpecs)}
                                                className="text-[11.5px] font-bold hover:underline"
                                                style={{ color: '#004ac6' }}
                                            >
                                                {showMoreRoomSpecs ? 'Thu gọn' : 'Thêm thông số chi tiết'}
                                            </button>
                                        </div>

                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                            <div>
                                                <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5">Mức nội thất</label>
                                                <select
                                                    value={editForm.furniture_level}
                                                    onChange={(e) => setEditForm({ ...editForm, furniture_level: e.target.value })}
                                                    className="w-full bg-white border rounded-lg px-3 py-2.5 text-xs font-semibold text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                    style={{ borderColor: '#c3c6d7' }}
                                                >
                                                    <option value="Không nội thất">Không nội thất (phòng trống)</option>
                                                    <option value="Nội thất cơ bản">Nội thất cơ bản</option>
                                                    <option value="Nội thất đầy đủ">Nội thất đầy đủ (Full đồ)</option>
                                                </select>
                                            </div>

                                            {(currentBuilding?.type === 'house' || currentBuilding?.type === 'apartment' || currentBuilding?.type === 'mini_apartment' || showMoreRoomSpecs) && (
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5">Số phòng ngủ</label>
                                                    <input
                                                        type="number" min="0" max="10" placeholder="1"
                                                        className="w-full bg-white border rounded-lg px-3 py-2.5 text-xs font-semibold text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                        style={{ borderColor: '#c3c6d7' }}
                                                        value={editForm.bedrooms}
                                                        onChange={(e) => setEditForm({ ...editForm, bedrooms: e.target.value })}
                                                    />
                                                </div>
                                            )}

                                            {(currentBuilding?.type === 'house' || currentBuilding?.type === 'apartment' || showMoreRoomSpecs) && (
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5">Số phòng tắm/WC</label>
                                                    <input
                                                        type="number" min="1" max="10" placeholder="1"
                                                        className="w-full bg-white border rounded-lg px-3 py-2.5 text-xs font-semibold text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                        style={{ borderColor: '#c3c6d7' }}
                                                        value={editForm.bathrooms}
                                                        onChange={(e) => setEditForm({ ...editForm, bathrooms: e.target.value })}
                                                    />
                                                </div>
                                            )}

                                            {(currentBuilding?.type === 'room' || currentBuilding?.type === 'mini_apartment' || showMoreRoomSpecs) && (
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5">Sức chứa tối đa</label>
                                                    <input
                                                        type="number" min="1" max="10" placeholder="2"
                                                        className="w-full bg-white border rounded-lg px-3 py-2.5 text-xs font-semibold text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                        style={{ borderColor: '#c3c6d7' }}
                                                        value={editForm.max_occupants}
                                                        onChange={(e) => setEditForm({ ...editForm, max_occupants: e.target.value })}
                                                    />
                                                </div>
                                            )}
                                        </div>

                                        <VehicleRuleFields
                                            value={{ max_vehicles: editForm.max_vehicles, allow_electric_vehicle: editForm.allow_electric_vehicle }}
                                            onChange={(v) => setEditForm({ ...editForm, ...v })}
                                        />

                                        {/* Tiện nghi cấu trúc nhanh (Toggle Badges) */}
                                        <div className="pt-2 border-t" style={{ borderColor: '#c3c6d7' }}>
                                            <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-2">Tiện nghi phòng</label>
                                            <div className="flex flex-wrap gap-2 text-xs">
                                                {[
                                                    { key: 'has_ac', label: 'Điều hòa' },
                                                    { key: 'has_private_bathroom', label: 'WC riêng khép kín' },
                                                    { key: 'has_balcony', label: 'Ban công / Lô gia' },
                                                    { key: 'has_water_heater', label: 'Bình nóng lạnh' },
                                                    { key: 'has_parking', label: 'Chỗ để xe' },
                                                    { key: 'has_wifi', label: 'Wifi Internet' },
                                                    { key: 'has_elevator', label: 'Thang máy' },
                                                    { key: 'has_window', label: 'Có cửa sổ' },
                                                ].map((item) => {
                                                    const active = Boolean(editForm[item.key]);
                                                    return (
                                                        <button
                                                            key={item.key}
                                                            type="button"
                                                            onClick={() => setEditForm(prev => ({ ...prev, [item.key]: active ? 0 : 1 }))}
                                                            className="px-3 py-1.5 rounded-lg font-semibold border transition-colors"
                                                            style={active
                                                                ? { backgroundColor: '#2563eb', borderColor: '#2563eb', color: '#ffffff' }
                                                                : { backgroundColor: '#ffffff', borderColor: '#c3c6d7', color: '#434655' }}
                                                        >
                                                            {active ? '✓ ' : ''}{item.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                </section>

                                {/* Card: Giá thuê & Chi phí dịch vụ */}
                                <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                    <div className="flex items-center gap-2.5 mb-5 pb-4 border-b" style={{ borderColor: '#c3c6d7' }}>
                                        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: '#dbe1ff' }}>
                                            <CircleDollarSign style={{ color: '#004ac6', width: 18, height: 18 }} />
                                        </div>
                                        <div>
                                            <h3 className="text-[15px] font-semibold text-[#191b23]">Giá thuê & Chi phí dịch vụ</h3>
                                            <p className="text-[12px] text-[#737686]">Đơn giá thuê hàng tháng và chi phí tiện ích đi kèm</p>
                                        </div>
                                    </div>

                                    {room.status === 'occupied' && (
                                        <div className="mb-5 px-3 py-2 rounded-lg text-xs font-medium" style={{ backgroundColor: '#fff5f5', color: '#ba1a1a' }}>
                                            Phòng đang có người thuê: chỉ mô tả và hình ảnh được lưu lại khi lưu thay đổi.
                                        </div>
                                    )}

                                    <div className="mb-5">
                                        <label className="block text-[13px] font-semibold mb-1.5" style={{ color: '#004ac6' }}>Giá thuê / tháng</label>
                                        <div className="relative">
                                            <input
                                                type="number" required
                                                className="w-full pl-4 pr-14 py-3.5 rounded-lg border text-lg font-bold focus:outline-none focus:ring-2 transition-all"
                                                style={{ borderColor: '#dbe1ff', backgroundColor: '#f3f3fe', color: '#004ac6' }}
                                                value={editForm.basePrice || ''}
                                                onChange={(e) => setEditForm({ ...editForm, basePrice: parseFloat(e.target.value) || 0 })}
                                            />
                                            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-[#737686]">VNĐ</span>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-3 gap-4">
                                        <div>
                                            <label className="flex items-center gap-1 text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5"><Zap size={12} style={{ color: '#f59e0b' }} /> Điện (đ/kWh)</label>
                                            <input
                                                type="number" required
                                                className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                style={{ borderColor: '#c3c6d7' }}
                                                value={editForm.electricityPrice || ''}
                                                onChange={(e) => setEditForm({ ...editForm, electricityPrice: parseFloat(e.target.value) || 0 })}
                                            />
                                        </div>
                                        <div>
                                            <label className="flex items-center gap-1 text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5"><Droplets size={12} style={{ color: '#004ac6' }} /> Nước (đ/m³)</label>
                                            <input
                                                type="number" required
                                                className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                style={{ borderColor: '#c3c6d7' }}
                                                value={editForm.waterPrice || ''}
                                                onChange={(e) => setEditForm({ ...editForm, waterPrice: parseFloat(e.target.value) || 0 })}
                                            />
                                        </div>
                                        <div>
                                            <label className="flex items-center gap-1 text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5"><CircleDollarSign size={12} style={{ color: '#16a34a' }} /> Dịch vụ (đ/người/tháng)</label>
                                            <input
                                                type="number" required
                                                className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                style={{ borderColor: '#c3c6d7' }}
                                                value={editForm.servicePrice || ''}
                                                onChange={(e) => setEditForm({ ...editForm, servicePrice: parseFloat(e.target.value) || 0 })}
                                            />
                                        </div>
                                    </div>
                                </section>

                                {/* Card: Mô tả & Ghi chú thêm */}
                                <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                    <div className="flex items-center justify-between gap-2.5 mb-4">
                                        <div className="flex items-center gap-2.5">
                                            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: '#dbe1ff' }}>
                                                <FileText style={{ color: '#004ac6', width: 18, height: 18 }} />
                                            </div>
                                            <div>
                                                <h3 className="text-[15px] font-semibold text-[#191b23]">Mô tả & Ghi chú thêm</h3>
                                                <p className="text-[12px] text-[#737686]">Tùy chọn — hệ thống có thể tự nhận diện thông số từ mô tả</p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                try {
                                                    const res = await aiService.generateDescription({
                                                        title: `Phòng ${editForm.roomNumber}`,
                                                        price: editForm.basePrice,
                                                        area: editForm.area,
                                                        location: room.building_name || 'Tòa nhà',
                                                        amenities: AMENITIES_LIST.filter(a => editForm.amenities[a.id]).map(a => a.name)
                                                    });
                                                    if (res.description) {
                                                        setEditForm(prev => ({ ...prev, description: res.description }));
                                                    }
                                                } catch (e) {
                                                    alert("Lỗi AI: " + e.message);
                                                }
                                            }}
                                            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-600 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100 transition-colors"
                                        >
                                            <Sparkles size={12} /> AI Gợi ý
                                        </button>
                                    </div>
                                    <textarea
                                        rows={3}
                                        placeholder="Ví dụ: Phòng tầng 3 rộng 25m2 full nội thất, có điều hòa, nóng lạnh, ban công thoáng, WC riêng..."
                                        className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all resize-none"
                                        style={{ borderColor: '#c3c6d7' }}
                                        value={editForm.description}
                                        onChange={(e) => {
                                            const desc = e.target.value;
                                            setEditForm(prev => ({ ...prev, description: desc }));
                                            if (desc.trim().length > 10) {
                                                const extracted = extractFromDescription(desc, editForm);
                                                setExtractedDescData(extracted);
                                            } else {
                                                setExtractedDescData({});
                                            }
                                        }}
                                    />

                                    {/* Giao diện xem lại và xác nhận trích xuất từ description */}
                                    {Object.keys(extractedDescData).length > 0 && (
                                        <div className="mt-3 p-3 rounded-lg border" style={{ backgroundColor: '#f3f3fe', borderColor: '#c3c6d7' }}>
                                            <div className="flex items-center justify-between mb-2">
                                                <span className="text-[12px] font-bold text-[#191b23]">
                                                    Thông số nhận diện từ mô tả:
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const updates = {};
                                                        if (extractedDescData.area_m2 && !editForm.area) updates.area = extractedDescData.area_m2.value;
                                                        if (extractedDescData.floor && !editForm.floor) updates.floor = extractedDescData.floor.value;
                                                        if (extractedDescData.bedrooms && !editForm.bedrooms) updates.bedrooms = extractedDescData.bedrooms.value;
                                                        if (extractedDescData.bathrooms && !editForm.bathrooms) updates.bathrooms = extractedDescData.bathrooms.value;
                                                        if (extractedDescData.max_occupants && !editForm.max_occupants) updates.max_occupants = extractedDescData.max_occupants.value;
                                                        if (extractedDescData.furniture_level) updates.furniture_level = extractedDescData.furniture_level.value;
                                                        if (extractedDescData.has_ac !== undefined) updates.has_ac = extractedDescData.has_ac.value;
                                                        if (extractedDescData.has_water_heater !== undefined) updates.has_water_heater = extractedDescData.has_water_heater.value;
                                                        if (extractedDescData.has_parking !== undefined) updates.has_parking = extractedDescData.has_parking.value;
                                                        if (extractedDescData.has_wifi !== undefined) updates.has_wifi = extractedDescData.has_wifi.value;
                                                        if (extractedDescData.has_balcony !== undefined) updates.has_balcony = extractedDescData.has_balcony.value;
                                                        if (extractedDescData.has_private_bathroom !== undefined) updates.has_private_bathroom = extractedDescData.has_private_bathroom.value;

                                                        setEditForm(prev => ({ ...prev, ...updates }));
                                                        setExtractedDescData({});
                                                    }}
                                                    className="text-[11px] font-bold text-[#434655] bg-white px-2.5 py-1 rounded-lg border hover:bg-[#2563eb] hover:text-white hover:border-[#2563eb] transition-colors"
                                                    style={{ borderColor: '#c3c6d7' }}
                                                >
                                                    Áp dụng vào form
                                                </button>
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {Object.entries(extractedDescData).map(([key, item]) => (
                                                    <span key={key} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white text-[11px] font-medium text-[#434655] border" style={{ borderColor: '#c3c6d7' }}>
                                                        ✓ {item.label}: <strong>{item.display}</strong>
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </section>

                                {/* Widget tham khảo giá thuê theo thị trường từ dữ liệu phòng đang chỉnh sửa */}
                                <AiPriceSuggestionWidget
                                    variant="market"
                                    initialData={{
                                        address_full: currentRoomDetails?.address_full || currentBuilding?.address_full || room.address_full || room.address || currentBuilding?.address,
                                        address: currentRoomDetails?.address_full || currentBuilding?.address_full || room.address_full || room.address || currentBuilding?.address,
                                        district: currentBuilding?.district || currentRoomDetails?.district || room.district,
                                        ward: currentBuilding?.ward || currentRoomDetails?.ward || room.ward,
                                        area: editForm.area,
                                        area_m2: editForm.area,
                                        floor: editForm.floor,
                                        bedrooms: editForm.bedrooms,
                                        bathrooms: editForm.bathrooms,
                                        max_occupants: editForm.max_occupants,
                                        furniture_level: editForm.furniture_level,
                                        has_ac: editForm.has_ac,
                                        has_water_heater: editForm.has_water_heater,
                                        has_parking: editForm.has_parking,
                                        has_wifi: editForm.has_wifi,
                                        has_balcony: editForm.has_balcony,
                                        has_private_bathroom: editForm.has_private_bathroom,
                                        has_elevator: editForm.has_elevator !== undefined ? editForm.has_elevator : currentBuilding?.has_elevator,
                                        has_fingerprint: editForm.has_fingerprint,
                                        has_loft: editForm.has_loft,
                                        free_hours: editForm.free_hours,
                                        has_washing_machine: editForm.has_washing_machine,
                                        has_fridge: editForm.has_fridge,
                                        alley_type: editForm.alley_type,
                                        amenities: editForm.amenities,
                                        type: currentBuilding?.type,
                                        room_type: currentBuilding?.type || currentRoomDetails?.building_type || room.building_type || room.type || 'Phòng trọ',
                                        title: editForm.roomNumber ? `Phòng ${editForm.roomNumber}` : '',
                                        description: editForm.description || room.description,
                                    }}
                                    currentPrice={editForm.basePrice}
                                    onApplyPrice={(suggestedPrice) => {
                                        setEditForm(prev => ({ ...prev, basePrice: suggestedPrice }));
                                    }}
                                    onFeaturesChange={(key, val) => {
                                        setEditForm(prev => ({ ...prev, [key]: val }));
                                    }}
                                />
                            </div>

                            {/* RIGHT COLUMN */}
                            <div className="lg:col-span-5 space-y-6">
                                {/* Card: Trạng thái phòng */}
                                <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                    <h3 className="text-[15px] font-semibold text-[#191b23] mb-1">Trạng thái phòng</h3>
                                    <p className="text-[12px] text-[#737686] mb-4">Tình trạng hiện tại của phòng</p>
                                    {room.status === 'occupied' || room.status === 'deposited' ? (
                                        <p className="text-xs italic" style={{ color: '#737686' }}>
                                            Không thể đổi trạng thái khi phòng đang {room.status === 'occupied' ? 'được thuê' : 'đặt cọc giữ chỗ'}.
                                        </p>
                                    ) : (
                                        <div className="space-y-2.5">
                                            {[
                                                { value: 'available', label: 'Sẵn sàng cho thuê', dot: '#2563eb' },
                                                { value: 'maintenance', label: 'Đang bảo trì', dot: '#f59e0b' },
                                            ].map(opt => (
                                                <label
                                                    key={opt.value}
                                                    className="cursor-pointer flex items-center justify-between p-3 rounded-lg border transition-all"
                                                    style={editForm.status === opt.value
                                                        ? { borderColor: '#2563eb', backgroundColor: 'rgba(219,225,255,0.3)' }
                                                        : { borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <input
                                                            type="radio" name="room_status_edit" value={opt.value}
                                                            checked={editForm.status === opt.value}
                                                            onChange={() => setEditForm({ ...editForm, status: opt.value })}
                                                            style={{ accentColor: '#2563eb' }}
                                                        />
                                                        <span className="text-sm font-medium text-[#191b23]">{opt.label}</span>
                                                    </div>
                                                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: opt.dot }} />
                                                </label>
                                            ))}
                                        </div>
                                    )}
                                </section>

                                {/* Card: Hình ảnh phòng */}
                                <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                    <div className="flex items-center justify-between mb-1">
                                        <h3 className="text-[15px] font-semibold text-[#191b23]">Ảnh thực tế phòng</h3>
                                        <span className="text-[11px] font-bold" style={{ color: editForm.images.length >= 3 ? '#16a34a' : '#f59e0b' }}>
                                            {editForm.images.length}/3 ảnh
                                        </span>
                                    </div>
                                    <p className="text-[12px] text-[#737686] mb-4">Yêu cầu tối thiểu 3 ảnh thực tế</p>
                                    <div className="grid grid-cols-3 gap-3">
                                        {editForm.images.map((img, idx) => (
                                            <div key={idx} className="relative aspect-square group rounded-lg overflow-hidden border" style={{ borderColor: '#c3c6d7' }}>
                                                <img src={img} className="w-full h-full object-cover" alt="room" />
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteImage(img)}
                                                    className="absolute top-1 right-1 w-6 h-6 rounded-full text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                                    style={{ backgroundColor: 'rgba(12,26,58,0.7)' }}
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                            </div>
                                        ))}
                                        <label className="aspect-square border-2 border-dashed rounded-lg flex flex-col items-center justify-center cursor-pointer hover:bg-[#f3f3fe] transition-colors text-[#737686] group" style={{ borderColor: '#c3c6d7' }}>
                                            {isUploading ? <Loader size={18} className="animate-spin" /> : <Plus size={22} className="group-hover:scale-110 transition-transform" />}
                                            <span className="text-[10px] font-bold mt-1">Thêm ảnh</span>
                                            <input type="file" className="hidden" accept="image/*" onChange={handleFileChange} disabled={isUploading} />
                                        </label>
                                    </div>
                                </section>

                                {/* Card: Tóm tắt */}
                                <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                    <h3 className="text-[15px] font-semibold text-[#191b23] mb-4">Tóm tắt thông tin</h3>
                                    <div className="space-y-3 text-sm">
                                        <div className="flex justify-between py-1.5 border-b" style={{ borderColor: '#c3c6d7' }}>
                                            <span className="text-[#737686]">Tòa nhà</span>
                                            <span className="font-medium text-[#191b23] text-right">{currentBuilding?.name || room.building_name || '—'}</span>
                                        </div>
                                        <div className="flex justify-between py-1.5 border-b" style={{ borderColor: '#c3c6d7' }}>
                                            <span className="text-[#737686]">Phòng</span>
                                            <span className="font-medium text-[#191b23]">{editForm.roomNumber || '—'} (Tầng {editForm.floor || '-'})</span>
                                        </div>
                                        <div className="flex justify-between py-1.5 border-b" style={{ borderColor: '#c3c6d7' }}>
                                            <span className="text-[#737686]">Diện tích</span>
                                            <span className="font-medium text-[#191b23]">{editForm.area || '-'} m²</span>
                                        </div>
                                        <div className="flex justify-between py-1.5 border-b" style={{ borderColor: '#c3c6d7' }}>
                                            <span className="text-[#737686]">Giá thuê</span>
                                            <span className="font-bold" style={{ color: '#004ac6' }}>{editForm.basePrice ? Number(editForm.basePrice).toLocaleString('vi-VN') : 0} đ/tháng</span>
                                        </div>
                                        <div className="flex justify-between items-center pt-1.5">
                                            <span className="text-[#737686]">Trạng thái</span>
                                            <span className="px-2.5 py-1 rounded-full font-semibold text-[11.5px]" style={{ backgroundColor: '#dbe1ff', color: '#004ac6' }}>
                                                {statusMeta.label}
                                            </span>
                                        </div>
                                    </div>
                                </section>
                            </div>
                        </div>
                    </div>

                    {/* Sticky footer */}
                    <div className="sticky bottom-0 border-t px-6 py-4 flex items-center justify-end gap-3" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                        <button
                            type="button"
                            onClick={() => setIsEditing(false)}
                            className="px-4 py-2.5 rounded-lg font-semibold text-sm text-[#434655] hover:bg-[#f3f3fe] transition-colors"
                        >
                            Hủy
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveEdit}
                            disabled={isSaving}
                            className="px-6 py-2.5 rounded-lg text-white font-semibold text-sm hover:opacity-90 disabled:opacity-50 transition-all flex items-center gap-2"
                            style={{ backgroundColor: '#2563eb' }}
                        >
                            {isSaving ? <Loader size={18} className="animate-spin" /> : <Check size={18} />}
                            {isSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(12,26,58,0.55)', fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            <div className="rounded-2xl w-full max-w-5xl h-[90vh] overflow-hidden flex flex-col shadow-2xl" style={{ backgroundColor: '#ffffff' }}>
                {/* Header */}
                <div className="px-6 py-5 border-b flex justify-between items-start gap-4 sticky top-0 z-20" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                    <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border" style={{ backgroundColor: 'rgba(219,225,255,0.6)', color: '#004ac6', borderColor: '#dbe1ff' }}>
                            <DoorOpen size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-3 flex-wrap">
                                {isEditing ? (
                                    <input
                                        type="text"
                                        className="text-[24px] font-semibold text-[#191b23] bg-white border rounded-lg px-2 py-1 outline-none focus:ring-2 transition-all"
                                        style={{ borderColor: '#c3c6d7' }}
                                        value={editForm.roomNumber}
                                        onChange={(e) => setEditForm({ ...editForm, roomNumber: e.target.value })}
                                    />
                                ) : (
                                    <h2 className="text-[24px] font-semibold leading-8 text-[#191b23]">Chi tiết phòng {details.room_number}</h2>
                                )}
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-medium" style={{ backgroundColor: statusMeta.bg, color: statusMeta.color }}>
                                    <StatusIcon size={13} />
                                    {statusMeta.label}
                                </span>
                            </div>
                            <p className="text-sm text-[#737686] flex items-center gap-1.5 mt-1">
                                <MapPin size={15} style={{ color: '#737686' }} />
                                Tầng {details.floor}{room.building_name ? ` • ${room.building_name}` : ''}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                        {isEditing ? (
                            <button
                                onClick={handleSaveEdit}
                                className="flex items-center gap-2 px-5 py-2.5 text-white rounded-lg text-sm font-semibold hover:opacity-90 transition-all"
                                style={{ backgroundColor: '#2563eb' }}
                            >
                                <Check size={16} /> Lưu thay đổi
                            </button>
                        ) : (
                            <button
                                onClick={() => setIsEditing(true)}
                                className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold border transition-colors hover:bg-[#f3f3fe]"
                                style={{ color: '#191b23', borderColor: '#c3c6d7' }}
                            >
                                <Pencil size={16} /> Chỉnh sửa phòng
                            </button>
                        )}
                        {displayStatus === 'available' && !isEditing && (
                            <button
                                onClick={() => onPostListing(room)}
                                className="flex items-center gap-1.5 px-5 py-2.5 text-white rounded-lg text-sm font-semibold hover:opacity-90 transition-all"
                                style={{ backgroundColor: '#2563eb' }}
                            >
                                <Plus size={16} /> Đăng tin cho thuê
                            </button>
                        )}
                        {displayStatus !== 'occupied' && !isEditing && (
                            <button
                                onClick={handleDeleteRoom}
                                className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold border transition-colors"
                                style={{ color: '#ba1a1a', borderColor: '#ffdad6', backgroundColor: '#fff5f5' }}
                            >
                                <Trash2 size={16} /> Xóa phòng
                            </button>
                        )}
                        <button
                            onClick={onClose}
                            aria-label="Đóng"
                            className="w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-[#f3f3fe]"
                            style={{ color: '#737686' }}
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex border-b px-6" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                    {[
                        { key: 'overview', label: 'Tổng quan' },
                        ...(displayStatus === 'available' ? [{ key: 'listing', label: 'Tin đăng' }] : []),
                        ...(displayStatus === 'occupied' ? [{ key: 'tenant', label: 'Người thuê & HĐ' }] : []),
                        ...(displayStatus === 'occupied' ? [{ key: 'utilities', label: 'Điện nước & Tiện ích' }] : []),
                        { key: 'images', label: `Hình ảnh (${images.length})` },
                    ].map(tab => (
                        <button
                            key={tab.key}
                            onClick={() => setActiveTab(tab.key)}
                            className="py-4 px-6 font-medium text-sm border-b-2 transition-colors"
                            style={activeTab === tab.key ? { borderColor: '#2563eb', color: '#004ac6' } : { borderColor: 'transparent', color: '#737686' }}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6" style={{ backgroundColor: '#faf8ff' }}>

                    {activeTab === 'overview' && (
                        <div className="flex flex-col gap-6">
                            {(() => {
                                const galleryImages = isEditing ? editForm.images : images;
                                if (!galleryImages || galleryImages.length === 0) return null;
                                return (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div className="sm:col-span-2 h-52 sm:h-60 rounded-xl overflow-hidden border" style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe' }}>
                                            <img src={galleryImages[0]} alt="" className="w-full h-full object-cover" />
                                        </div>
                                        <div className="grid grid-cols-2 sm:grid-cols-1 gap-3 h-28 sm:h-60">
                                            {galleryImages.slice(1, 3).map((img, i) => (
                                                <div key={i} className="rounded-xl overflow-hidden border" style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe' }}>
                                                    <img src={img} alt="" className="w-full h-full object-cover" />
                                                </div>
                                            ))}
                                            {galleryImages.length < 2 && <div className="rounded-xl border border-dashed hidden sm:block" style={{ borderColor: '#c3c6d7' }} />}
                                        </div>
                                    </div>
                                );
                            })()}

                            {!isEditing && displayStatus === 'occupied' && details.contract && (
                                <div className="p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={{ backgroundColor: '#dae2ff', borderColor: '#b4c5ff' }}>
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-white shrink-0 overflow-hidden" style={{ backgroundColor: '#2563eb' }}>
                                            {details.contract.tenant_avatar ? (
                                                <img src={details.contract.tenant_avatar} alt="" className="w-full h-full object-cover" />
                                            ) : (
                                                (details.contract.tenant_name || '?').charAt(0).toUpperCase()
                                            )}
                                        </div>
                                        <div>
                                            <p className="text-sm font-semibold text-[#191b23]">{details.contract.tenant_name}</p>
                                            <p className="text-sm text-[#394668]">{details.contract.tenant_phone} • Hợp đồng đến {new Date(details.contract.end_date).toLocaleDateString('vi-VN')}</p>
                                        </div>
                                    </div>
                                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-sm font-medium border self-start sm:self-center" style={{ backgroundColor: '#ffffff', color: '#004ac6', borderColor: '#b4c5ff' }}>
                                        <CircleCheck size={14} /> Đang hiệu lực
                                    </span>
                                </div>
                            )}

                            <div className="grid md:grid-cols-2 gap-6">
                                <div className="bg-white p-6 rounded-xl border shadow-sm">
                                    <h3 className="font-bold text-gray-800 mb-4 flex items-center"><Building2 size={18} className="mr-2 text-indigo-600" /> Thông tin phòng</h3>
                                    {isEditing && (
                                        <div className="mb-4">
                                            <AiPriceSuggestionWidget
                                                initialData={{
                                                    address_full: currentRoomDetails?.address_full || currentBuilding?.address_full || room.address_full || room.address || currentBuilding?.address,
                                                    address: currentRoomDetails?.address_full || currentBuilding?.address_full || room.address_full || room.address || currentBuilding?.address,
                                                    district: currentBuilding?.district || currentRoomDetails?.district || room.district || 'Cầu Giấy',
                                                    ward: currentBuilding?.ward || currentRoomDetails?.ward || room.ward,
                                                    room_type: currentBuilding?.type || currentRoomDetails?.building_type || currentRoomDetails?.type || room.building_type || room.type || 'Phòng trọ',
                                                    area: editForm.area,
                                                    area_m2: editForm.area,
                                                    floor: editForm.floor,
                                                    bedrooms: editForm.bedrooms,
                                                    bathrooms: editForm.bathrooms,
                                                    max_occupants: editForm.max_occupants,
                                                    furniture_level: editForm.furniture_level,
                                                    has_ac: editForm.has_ac,
                                                    has_water_heater: editForm.has_water_heater,
                                                    has_parking: editForm.has_parking,
                                                    has_wifi: editForm.has_wifi,
                                                    has_balcony: editForm.has_balcony,
                                                    has_private_bathroom: editForm.has_private_bathroom,
                                                    has_elevator: editForm.has_elevator !== undefined ? editForm.has_elevator : currentBuilding?.has_elevator,
                                                    has_fingerprint: editForm.has_fingerprint,
                                                    has_loft: editForm.has_loft,
                                                    free_hours: editForm.free_hours,
                                                    has_washing_machine: editForm.has_washing_machine,
                                                    has_fridge: editForm.has_fridge,
                                                    alley_type: editForm.alley_type,
                                                    amenities: editForm.amenities,
                                                    title: room.room_number ? `Phòng ${room.room_number}` : '',
                                                    description: editForm.description || room.description,
                                                }}
                                                currentPrice={editForm.basePrice}
                                                onApplyPrice={(suggestedPrice) => {
                                                    setEditForm(prev => ({ ...prev, basePrice: suggestedPrice }));
                                                }}
                                                onFeaturesChange={(key, val) => {
                                                    setEditForm(prev => ({ ...prev, [key]: val }));
                                                }}
                                            />
                                        </div>
                                    )}
                                    {isEditing && room.status === 'occupied' && (
                                        <div className="mb-4 px-3 py-2 rounded-lg text-xs font-medium" style={{ backgroundColor: '#fff5f5', color: '#ba1a1a' }}>
                                            Phòng đang có người thuê: chỉ mô tả, tiện nghi và hình ảnh được lưu lại.
                                        </div>
                                    )}
                                    <div className="space-y-3 text-sm">
                                        <div className="flex justify-between py-2 border-b border-gray-100">
                                            <span className="text-gray-500">Giá thuê niêm yết</span>
                                            {isEditing ? (
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="number"
                                                        className="w-32 text-right font-bold text-indigo-600 border border-indigo-200 rounded px-2 py-1 outline-none"
                                                        value={editForm.basePrice}
                                                        onChange={(e) => setEditForm({ ...editForm, basePrice: parseFloat(e.target.value) || 0 })}
                                                    />
                                                    <span className="text-gray-400">đ</span>
                                                </div>
                                            ) : (
                                                <span className="font-bold text-indigo-600 text-lg">{new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(details.base_price)}</span>
                                            )}
                                        </div>
                                        <div className="flex justify-between items-center py-2 border-b border-gray-100">
                                            <span className="text-gray-500">Diện tích</span>
                                            {isEditing ? (
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="number"
                                                        className="w-20 text-right font-medium border border-indigo-200 rounded px-2 py-1 outline-none"
                                                        value={editForm.area}
                                                        onChange={(e) => setEditForm({ ...editForm, area: parseFloat(e.target.value) || 0 })}
                                                    />
                                                    <span className="text-gray-400">m²</span>
                                                </div>
                                            ) : (
                                                <span className="font-medium">{details.area} m²</span>
                                            )}
                                        </div>
                                        <div className="flex justify-between items-center py-2 border-b border-gray-100">
                                            <span className="text-gray-500">Tầng</span>
                                            {isEditing ? (
                                                <input
                                                    type="number"
                                                    className="w-16 text-right font-medium border border-indigo-200 rounded px-2 py-1 outline-none"
                                                    value={editForm.floor}
                                                    onChange={(e) => setEditForm({ ...editForm, floor: parseInt(e.target.value) || 0 })}
                                                />
                                            ) : (
                                                <span className="font-medium">{details.floor}</span>
                                            )}
                                        </div>
                                        {isEditing && (
                                            <div className="py-3 border-b border-gray-100">
                                                <span className="text-gray-500 block mb-2">Trạng thái phòng</span>
                                                {room.status === 'occupied' || room.status === 'deposited' ? (
                                                    <p className="text-xs text-gray-400 italic">
                                                        Không thể đổi trạng thái khi phòng đang {room.status === 'occupied' ? 'được thuê' : 'đặt cọc giữ chỗ'}.
                                                    </p>
                                                ) : (
                                                    <div className="grid grid-cols-2 gap-2">
                                                        {['available', 'maintenance'].map(st => {
                                                            const meta = ROOM_STATUS_META[st];
                                                            const selected = editForm.status === st;
                                                            return (
                                                                <button
                                                                    key={st}
                                                                    type="button"
                                                                    onClick={() => setEditForm(prev => ({ ...prev, status: st }))}
                                                                    className="px-3 py-2 rounded-lg border text-center text-sm font-semibold transition-all"
                                                                    style={selected ? { borderColor: '#2563eb', backgroundColor: 'rgba(219,225,255,0.5)', color: '#004ac6' } : { borderColor: '#c3c6d7', color: '#737686' }}
                                                                >
                                                                    {meta.label}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                        <div className="flex justify-between items-center py-2 border-b border-gray-100">
                                            <span className="text-gray-500 flex items-center gap-1"><Zap size={14} className="text-yellow-500" /> Giá điện</span>
                                            {isEditing ? (
                                                <div className="flex items-center gap-1">
                                                    <input
                                                        type="number"
                                                        className="w-24 text-right font-medium border border-indigo-200 rounded px-2 py-1 outline-none"
                                                        value={editForm.electricityPrice}
                                                        onChange={(e) => setEditForm({ ...editForm, electricityPrice: parseFloat(e.target.value) || 0 })}
                                                    />
                                                    <span className="text-[10px] text-gray-400">đ/kWh</span>
                                                </div>
                                            ) : (
                                                <span className="font-medium">{new Intl.NumberFormat('vi-VN').format(details.electricity_price || 0)} đ/kWh</span>
                                            )}
                                        </div>
                                        <div className="flex justify-between items-center py-2 border-b border-gray-100">
                                            <span className="text-gray-500 flex items-center gap-1"><Droplets size={14} className="text-blue-500" /> Giá nước</span>
                                            {isEditing ? (
                                                <div className="flex items-center gap-1">
                                                    <input
                                                        type="number"
                                                        className="w-24 text-right font-medium border border-indigo-200 rounded px-2 py-1 outline-none"
                                                        value={editForm.waterPrice}
                                                        onChange={(e) => setEditForm({ ...editForm, waterPrice: parseFloat(e.target.value) || 0 })}
                                                    />
                                                    <span className="text-[10px] text-gray-400">đ/m³</span>
                                                </div>
                                            ) : (
                                                <span className="font-medium">{new Intl.NumberFormat('vi-VN').format(details.water_price || 0)} đ/m³</span>
                                            )}
                                        </div>
                                        <div className="flex justify-between items-center py-2 border-b border-gray-100">
                                            <span className="text-gray-500 flex items-center gap-1"><CircleDollarSign size={14} className="text-green-500" /> Dịch vụ</span>
                                            {isEditing ? (
                                                <div className="flex items-center gap-1">
                                                    <input
                                                        type="number"
                                                        className="w-24 text-right font-medium border border-indigo-200 rounded px-2 py-1 outline-none"
                                                        value={editForm.servicePrice}
                                                        onChange={(e) => setEditForm({ ...editForm, servicePrice: parseFloat(e.target.value) || 0 })}
                                                    />
                                                    <span className="text-[10px] text-gray-400">đ/tháng</span>
                                                </div>
                                            ) : (
                                                <span className="font-medium">{new Intl.NumberFormat('vi-VN').format(details.service_price || 0)} đ/người/tháng</span>
                                            )}
                                        </div>

                                        {/* Đặc điểm nổi bật của phòng */}
                                        <div className="pt-3 border-t border-gray-100">
                                            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block mb-2">Đặc điểm nổi bật của phòng</label>
                                            <div className="flex flex-wrap gap-1.5 text-xs">
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_ac: prev.has_ac ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_ac : details.has_ac)
                                                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-blue-400'}`}
                                                >
                                                    ❄️ Có điều hòa
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_private_bathroom: prev.has_private_bathroom ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_private_bathroom : details.has_private_bathroom)
                                                            ? 'bg-cyan-600 text-white border-cyan-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-cyan-400'}`}
                                                >
                                                    🚿 WC riêng
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_balcony: prev.has_balcony ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_balcony : details.has_balcony)
                                                            ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-teal-400'}`}
                                                >
                                                    🌿 Ban công
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_window: prev.has_window ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_window : details.has_window)
                                                            ? 'bg-sky-700 text-white border-sky-700 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-sky-500'}`}
                                                >
                                                    🪟 Có cửa sổ
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_water_heater: prev.has_water_heater ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_water_heater : details.has_water_heater)
                                                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-amber-400'}`}
                                                >
                                                    🔥 Nóng lạnh
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_parking: prev.has_parking ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_parking : details.has_parking)
                                                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-emerald-400'}`}
                                                >
                                                    🛵 Chỗ để xe
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_wifi: prev.has_wifi ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_wifi : details.has_wifi)
                                                            ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-purple-400'}`}
                                                >
                                                    📶 Wifi
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_elevator: prev.has_elevator ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? (editForm.has_elevator !== undefined ? editForm.has_elevator : currentBuilding?.has_elevator) : (details.has_elevator ?? currentBuilding?.has_elevator))
                                                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-indigo-400'}`}
                                                >
                                                    🛗 Thang máy
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_fingerprint: prev.has_fingerprint ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_fingerprint : details.has_fingerprint)
                                                            ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-rose-400'}`}
                                                >
                                                    🔐 Khóa vân tay
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_loft: prev.has_loft ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_loft : details.has_loft)
                                                            ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-orange-400'}`}
                                                >
                                                    🪜 Gác xép
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, free_hours: prev.free_hours ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.free_hours : details.free_hours)
                                                            ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-sky-400'}`}
                                                >
                                                    🕒 Giờ tự do
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_washing_machine: prev.has_washing_machine ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_washing_machine : details.has_washing_machine)
                                                            ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-teal-500'}`}
                                                >
                                                    🧺 Máy giặt
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!isEditing}
                                                    onClick={() => isEditing && setEditForm(prev => ({ ...prev, has_fridge: prev.has_fridge ? 0 : 1 }))}
                                                    className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                        (isEditing ? editForm.has_fridge : details.has_fridge)
                                                            ? 'bg-slate-700 text-white border-slate-700 shadow-xs'
                                                            : 'bg-white text-slate-500 border-slate-200'
                                                    } ${!isEditing ? 'cursor-default' : 'hover:border-slate-500'}`}
                                                >
                                                    🧊 Tủ lạnh
                                                </button>
                                            </div>
                                            <div className="mt-3 flex items-center justify-between text-xs">
                                                <span className="text-gray-500 font-medium">Vị trí ngõ / đường</span>
                                                {isEditing ? (
                                                    <select
                                                        value={editForm.alley_type || 'unknown'}
                                                        onChange={(e) => setEditForm(prev => ({ ...prev, alley_type: e.target.value }))}
                                                        className="border border-indigo-200 rounded px-2 py-1 text-xs font-medium bg-white outline-none"
                                                    >
                                                        <option value="unknown">Chưa rõ</option>
                                                        <option value="mat_pho">Mặt phố / Mặt đường</option>
                                                        <option value="ngo_o_to">Ngõ ô tô</option>
                                                        <option value="ngo_xe_may">Ngõ xe máy</option>
                                                    </select>
                                                ) : (
                                                    <span className="font-medium text-gray-700">
                                                        {({ mat_pho: 'Mặt phố / Mặt đường', ngo_o_to: 'Ngõ ô tô', ngo_xe_may: 'Ngõ xe máy', unknown: 'Chưa rõ' })[details.alley_type || 'unknown']}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-white p-6 rounded-xl border shadow-sm flex flex-col justify-between">
                                    <div>
                                        <div className="flex justify-between items-center mb-4">
                                            <h3 className="font-bold text-gray-800">Mô tả</h3>
                                            {isEditing && (
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const amenitiesList = AMENITIES_LIST.filter(a => editForm.amenities[a.id]).map(a => a.name);
                                                        try {
                                                            const res = await aiService.generateDescription({
                                                                title: `Phòng ${editForm.roomNumber}`,
                                                                price: editForm.basePrice,
                                                                area: editForm.area,
                                                                location: room.building_name || 'Tòa nhà',
                                                                amenities: amenitiesList
                                                            });
                                                            if (res.description) {
                                                                setEditForm(prev => ({ ...prev, description: res.description }));
                                                            }
                                                        } catch (e) {
                                                            alert("Lỗi AI: " + e.message);
                                                        }
                                                    }}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-600 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100 transition-colors"
                                                >
                                                    <Sparkles size={12} /> AI Gợi ý
                                                </button>
                                            )}
                                        </div>
                                        {isEditing ? (
                                            <textarea
                                                className="w-full h-32 text-sm text-gray-600 leading-relaxed border border-indigo-200 rounded-xl p-3 outline-none focus:ring-2 focus:ring-indigo-500"
                                                value={editForm.description}
                                                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                                            />
                                        ) : (
                                            <p className="text-sm text-gray-600 leading-relaxed">{details.description || "Chưa có mô tả chi tiết."}</p>
                                        )}
                                    </div>
                                    {details.virtual_tour_url && !isEditing && (
                                        <a href={details.virtual_tour_url} target="_blank" rel="noreferrer" className="mt-4 flex items-center justify-center gap-2 p-3 bg-indigo-50 text-indigo-700 rounded-xl font-bold text-sm hover:bg-indigo-100 transition-colors">
                                            <Video size={18} /> Xem AI Virtual Tour <ExternalLink size={14} />
                                        </a>
                                    )}
                                </div>
                            </div>

                            <div className="bg-white p-6 rounded-xl border shadow-sm">
                                <h3 className="font-bold text-gray-800 mb-6 flex items-center gap-2">
                                    <Plus size={18} className="text-indigo-600" /> Tiện ích & Xác thực AI
                                </h3>

                                {isEditing ? (
                                    <div className="space-y-6">
                                        <div className="flex flex-wrap gap-2 mb-6">
                                            {AMENITIES_LIST.map(amenity => {
                                                const isSelected = !!editForm.amenities[amenity.id];
                                                return (
                                                    <button
                                                        key={amenity.id}
                                                        onClick={() => {
                                                            const newAmenities = { ...editForm.amenities };
                                                            if (isSelected) {
                                                                delete newAmenities[amenity.id];
                                                            } else {
                                                                newAmenities[amenity.id] = { verified: false };
                                                            }
                                                            setEditForm({ ...editForm, amenities: newAmenities });
                                                        }}
                                                        className={`flex items-center gap-2 px-4 py-2 rounded-xl border-2 transition-all ${isSelected
                                                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg'
                                                            : 'bg-white border-gray-100 text-gray-500 hover:border-indigo-200'
                                                            }`}
                                                    >
                                                        <amenity.icon size={14} />
                                                        <span className="text-[11px] font-black uppercase tracking-widest">{amenity.name}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div className="grid grid-cols-2 lg:grid-cols-3 gap-6 pt-6 border-t">
                                            {AMENITIES_LIST.filter(a => !!editForm.amenities[a.id]).map(amenity => (
                                                <div key={amenity.id} className="bg-gray-50 rounded-2xl p-4 border border-gray-100">
                                                    <div className="flex items-center justify-between mb-4">
                                                        <div className="flex items-center gap-2">
                                                            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                                                                <amenity.icon size={16} />
                                                            </div>
                                                            <span className="font-bold text-gray-700 text-sm">{amenity.name}</span>
                                                        </div>
                                                        {editForm.amenities[amenity.id].verified && (
                                                            <span className="bg-green-100 text-green-700 text-[8px] font-black uppercase tracking-widest px-2 py-1 rounded-full flex items-center gap-1">
                                                                <CircleCheck size={10} /> Đã có ảnh
                                                            </span>
                                                        )}
                                                    </div>

                                                    <AIAmenityVerifier
                                                        onVerified={(imageUrl) => {
                                                            setEditForm(prev => ({
                                                                ...prev,
                                                                amenities: {
                                                                    ...prev.amenities,
                                                                    [amenity.id]: { verified: true, image_url: imageUrl }
                                                                }
                                                            }));
                                                        }}
                                                    />

                                                    {editForm.amenities[amenity.id].image_url && (
                                                        <div className="mt-3 relative aspect-video rounded-xl overflow-hidden shadow-sm border border-gray-200">
                                                            <img src={editForm.amenities[amenity.id].image_url} alt={amenity.name} className="w-full h-full object-cover" />
                                                            <div className="absolute top-2 left-2 px-2 py-0.5 bg-black/50 backdrop-blur-sm text-white text-[8px] font-black uppercase tracking-widest rounded-lg">
                                                                Ảnh xác thực
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-6">
                                        {(() => {
                                            try {
                                                const roomAmenities = typeof details.amenities === 'string' ? JSON.parse(details.amenities) : (details.amenities || {});
                                                return AMENITIES_LIST.filter(a => roomAmenities[a.id]).map(amenity => {
                                                    const verifyData = roomAmenities[amenity.id];
                                                    return (
                                                        <div key={amenity.id} className="group relative flex flex-col gap-3 p-4 rounded-2xl bg-gray-50 border border-gray-100 hover:border-indigo-200 hover:bg-white transition-all duration-300 shadow-sm hover:shadow-md">
                                                            <div className="flex justify-between items-center">
                                                                <div className="flex items-center gap-3">
                                                                    <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl group-hover:bg-indigo-600 group-hover:text-white transition-colors duration-300">
                                                                        <amenity.icon size={20} />
                                                                    </div>
                                                                    <span className="font-bold text-gray-700">{amenity.name}</span>
                                                                </div>
                                                                {verifyData.verified && (
                                                                    <div className="px-2 py-1 bg-green-100 text-green-700 text-[10px] font-black uppercase tracking-widest rounded-full flex items-center gap-1">
                                                                        <CircleCheck size={10} /> Đã có ảnh
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {verifyData.image_url && (
                                                                <div className="relative aspect-square rounded-xl overflow-hidden shadow-inner border border-gray-200">
                                                                    <img src={verifyData.image_url} alt={amenity.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent"></div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                });
                                            } catch (e) {
                                                console.error("Error parsing amenities:", e);
                                                return <p className="text-gray-400 italic text-sm">Không thể nạp dữ liệu tiện ích</p>;
                                            }
                                        })()}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {activeTab === 'listing' && (
                        <RoomListingTab room={details} building={currentBuilding} />
                    )}

                    {activeTab === 'tenant' && details.contract && (
                        <div className="space-y-6">
                            {/* Tenant Info Card */}
                            <div className="bg-white p-6 rounded-2xl border shadow-md relative overflow-hidden group">
                                <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-50 rounded-bl-full -mr-16 -mt-16 transition-all group-hover:bg-indigo-100"></div>

                                <div className="flex items-start gap-6 relative z-10">
                                    <div className="w-20 h-20 rounded-2xl overflow-hidden shrink-0 border-4 border-white shadow-lg">
                                        {details.contract.tenant_avatar ?
                                            <img src={details.contract.tenant_avatar} alt="Tenant" className="w-full h-full object-cover" /> :
                                            <div className="w-full h-full bg-indigo-600 flex items-center justify-center text-white font-black text-2xl uppercase">
                                                {details.contract.tenant_name?.charAt(0)}
                                            </div>
                                        }
                                    </div>
                                    <div className="flex-1">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <h3 className="font-black text-xl text-gray-900 tracking-tight">{details.contract.tenant_name}</h3>
                                                <div className="mt-1 flex items-center gap-4 text-sm text-gray-500 font-medium">
                                                    <span className="flex items-center gap-1"><span className="text-indigo-500">📞</span> {details.contract.tenant_phone}</span>
                                                    <span className="flex items-center gap-1"><span className="text-indigo-500">✉️</span> {details.contract.tenant_email}</span>
                                                </div>
                                            </div>
                                            <span className="bg-green-100 text-green-700 px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest border border-green-200">
                                                Hợp đồng hiệu lực
                                            </span>
                                        </div>

                                        <div className="mt-4 flex gap-2">
                                            <button className="px-4 py-2 bg-indigo-50 text-indigo-700 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-colors">Gửi thông báo</button>
                                            <button className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-xs font-bold hover:bg-gray-50 transition-colors">Xem lịch sử thanh toán</button>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Contract Timeline & Details */}
                            <div className="grid md:grid-cols-3 gap-6">
                                <div className="md:col-span-2 bg-white p-6 rounded-2xl border shadow-sm flex flex-col justify-between">
                                    <h3 className="font-black text-gray-800 mb-6 flex items-center gap-2">
                                        <FileText size={20} className="text-indigo-600" /> THỜI HẠN & CHI PHÍ
                                    </h3>

                                    <div className="relative pt-4 pb-8 px-2">
                                        {/* Timeline Bar */}
                                        <div className="absolute top-1/2 left-0 right-0 h-1.5 bg-gray-100 rounded-full -translate-y-1/2"></div>
                                        <div className="absolute top-1/2 left-0 h-1.5 bg-indigo-600 rounded-full -translate-y-1/2" style={{ width: '60%' }}></div>

                                        <div className="flex justify-between relative px-2">
                                            <div className="text-center">
                                                <div className="w-4 h-4 rounded-full bg-indigo-600 border-4 border-white shadow-sm mx-auto mb-2"></div>
                                                <p className="text-[10px] font-black text-gray-400">BẮT ĐẦU</p>
                                                <p className="text-sm font-bold text-gray-800">{new Date(details.contract.start_date).toLocaleDateString('vi-VN')}</p>
                                            </div>
                                            <div className="text-center">
                                                <div className="w-4 h-4 rounded-full bg-white border-4 border-gray-200 shadow-sm mx-auto mb-2"></div>
                                                <p className="text-[10px] font-black text-gray-400">KẾT THÚC</p>
                                                <p className="text-sm font-bold text-gray-800">{new Date(details.contract.end_date).toLocaleDateString('vi-VN')}</p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4 mt-4">
                                        <div className="p-4 bg-indigo-50/50 rounded-2xl border border-indigo-100/50">
                                            <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest mb-1">Tiền thuê / tháng</p>
                                            <p className="text-xl font-black text-indigo-700">{new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(details.contract.monthly_price)}</p>
                                        </div>
                                        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Tiền cọc giữ chỗ</p>
                                            <p className="text-xl font-black text-gray-700">{new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(details.contract.deposit_amount)}</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-white p-6 rounded-2xl border shadow-sm">
                                    <h3 className="font-black text-gray-800 mb-6">TÀI LIỆU</h3>
                                    <div className="space-y-4">
                                        <div className="p-4 rounded-2xl bg-gray-50 border border-dashed border-gray-300 flex flex-col items-center justify-center text-center">
                                            <div className="w-12 h-12 rounded-xl bg-orange-100 flex items-center justify-center text-orange-600 mb-3">
                                                <FileText size={24} />
                                            </div>
                                            <p className="text-sm font-bold text-gray-800">Hợp đồng điện tử</p>
                                            <p className="text-[10px] text-gray-500 mt-1 uppercase">PDF Document</p>
                                            <a
                                                href={details.contract.contract_url || "#"}
                                                target="_blank"
                                                rel="noreferrer"
                                                className={`mt-4 w-full py-2 rounded-xl font-bold text-xs transition-colors ${details.contract.contract_url ? 'bg-orange-600 text-white hover:bg-orange-700' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}
                                            >
                                                {details.contract.contract_url ? 'Xem chi tiết' : 'Chưa cập nhật'}
                                            </a>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'utilities' && (
                        <div className="space-y-6">
                            <div className="grid md:grid-cols-3 gap-6">
                                {/* Left Column: Electricity & Water */}
                                <div className="md:col-span-2 space-y-6">
                                    <div className="grid grid-cols-2 gap-6">
                                        {/* Electricity Card */}
                                        <div className="bg-white p-6 rounded-2xl border shadow-sm relative overflow-hidden">
                                            <div className="absolute -top-4 -right-4 w-20 h-20 bg-yellow-50 rounded-full blur-2xl"></div>
                                            <div className="relative z-10">
                                                <div className="flex justify-between items-center mb-6">
                                                    <div className="w-10 h-10 rounded-xl bg-yellow-100 text-yellow-600 flex items-center justify-center font-bold">⚡</div>
                                                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">ĐIỆN</span>
                                                </div>
                                                {details.latest_electricity ? (
                                                    <div className="space-y-4">
                                                        <div>
                                                            <p className="text-3xl font-black text-gray-800">{details.latest_electricity.new_index}<span className="text-sm font-bold text-gray-400 ml-1">kWh</span></p>
                                                            <p className="text-[10px] text-gray-500 font-bold uppercase mt-1">Chỉ số cuối cùng</p>
                                                        </div>
                                                        <div className="pt-4 border-t border-gray-100 flex justify-between items-center">
                                                            <span className="text-[10px] font-bold text-gray-400 mb-1">NGÀY CHỐT</span>
                                                            <span className="text-xs font-black text-gray-700">{new Intl.DateTimeFormat('vi-VN').format(new Date(details.latest_electricity.record_date))}</span>
                                                        </div>
                                                    </div>
                                                ) : <p className="text-sm text-gray-400 italic py-8 text-center">Chưa có dữ liệu</p>}
                                            </div>
                                        </div>

                                        {/* Water Card */}
                                        <div className="bg-white p-6 rounded-2xl border shadow-sm relative overflow-hidden">
                                            <div className="absolute -top-4 -right-4 w-20 h-20 bg-blue-50 rounded-full blur-2xl"></div>
                                            <div className="relative z-10">
                                                <div className="flex justify-between items-center mb-6">
                                                    <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center font-bold">💧</div>
                                                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">NƯỚC</span>
                                                </div>
                                                {details.latest_water ? (
                                                    <div className="space-y-4">
                                                        <div>
                                                            <p className="text-3xl font-black text-gray-800">{details.latest_water.new_index}<span className="text-sm font-bold text-gray-400 ml-1">m³</span></p>
                                                            <p className="text-[10px] text-gray-500 font-bold uppercase mt-1">Chỉ số cuối cùng</p>
                                                        </div>
                                                        <div className="pt-4 border-t border-gray-100 flex justify-between items-center">
                                                            <span className="text-[10px] font-bold text-gray-400 mb-1">NGÀY CHỐT</span>
                                                            <span className="text-xs font-black text-gray-700">{new Intl.DateTimeFormat('vi-VN').format(new Date(details.latest_water.record_date))}</span>
                                                        </div>
                                                    </div>
                                                ) : <p className="text-sm text-gray-400 italic py-8 text-center">Chưa có dữ liệu</p>}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Assets & Maintenance Reminders */}
                                    <div className="bg-white p-6 rounded-2xl border shadow-sm">
                                        <h3 className="font-black text-gray-800 mb-6 flex items-center gap-2">
                                            <Wrench size={18} className="text-orange-500" /> TÀI SẢN & BẢO TRÌ ĐỊNH KỲ
                                        </h3>
                                        {details.assets && details.assets.length > 0 ? (
                                            <div className="grid grid-cols-2 gap-4">
                                                {details.assets.map(asset => {
                                                    const lastCheck = asset.last_check_date ? new Date(asset.last_check_date) : null;
                                                    const sixMonthsAgo = new Date();
                                                    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
                                                    const needsRemind = lastCheck && lastCheck < sixMonthsAgo;

                                                    return (
                                                        <div key={asset.asset_id} className={`p-4 rounded-2xl border transition-all ${needsRemind ? 'border-orange-200 bg-orange-50/30' : 'border-gray-100 bg-gray-50/50'}`}>
                                                            <div className="flex justify-between items-start mb-2">
                                                                <span className="font-black text-sm text-gray-800 uppercase tracking-tight">{asset.item_name}</span>
                                                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${asset.condition_status === 'good' ? 'bg-green-100 text-green-700' :
                                                                    asset.condition_status === 'new' ? 'bg-indigo-100 text-indigo-700' : 'bg-red-100 text-red-700'
                                                                    }`}>
                                                                    {asset.condition_status}
                                                                </span>
                                                            </div>
                                                            <div className="flex justify-between items-center mt-3">
                                                                <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Lần cuối: {lastCheck ? lastCheck.toLocaleDateString('vi-VN') : '---'}</p>
                                                                {needsRemind && (
                                                                    <div className="flex items-center gap-1 text-[9px] font-black text-orange-600 bg-white px-2 py-1 rounded-full shadow-sm animate-pulse border border-orange-100">
                                                                        ⚠️ NHẮC BẢO TRÌ
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <p className="text-sm text-gray-400 italic text-center py-6">Chưa cập nhật danh sách tài sản</p>
                                        )}
                                    </div>
                                </div>

                                {/* Right Column: Service Prices & Recent Requests */}
                                <div className="space-y-6">
                                    <div className="bg-indigo-600 p-6 rounded-2xl shadow-xl text-white relative overflow-hidden">
                                        <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16 blur-2xl"></div>
                                        <h3 className="font-black text-white mb-6 uppercase tracking-widest text-xs relative z-10">Bảng giá dịch vụ</h3>
                                        <div className="space-y-4 relative z-10">
                                            {details.utility_configs?.map(cfg => (
                                                <div key={cfg.config_id} className="flex justify-between items-center border-b border-indigo-500/50 pb-2 last:border-0">
                                                    <span className="text-xs font-bold text-indigo-100 capitalize">{cfg.name}</span>
                                                    <span className="text-sm font-black">{new Intl.NumberFormat('vi-VN').format(cfg.price)} <span className="text-[10px] text-indigo-200">/ {cfg.type === 'electricity' ? 'kWh' : 'm³'}</span></span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Maintenance History Fragment */}
                                    {details.maintenance_requests && details.maintenance_requests.length > 0 && (
                                        <div className="bg-white p-6 rounded-2xl border shadow-sm">
                                            <h3 className="font-black text-gray-800 mb-4 text-xs uppercase tracking-widest">Sửa chữa gần đây</h3>
                                            <div className="space-y-3">
                                                {details.maintenance_requests.map(req => (
                                                    <div key={req.request_id} className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                                                        <div className="flex justify-between mb-1">
                                                            <span className={`text-[8px] font-black px-2 py-0.5 rounded-full uppercase ${req.status === 'open' ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}`}>
                                                                {req.status}
                                                            </span>
                                                        </div>
                                                        <p className="text-xs font-bold text-gray-700 line-clamp-2">{req.issue_description}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'images' && (
                        <div className="">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="font-semibold text-[#191b23] flex items-center gap-2"><ImageIcon size={20} style={{ color: '#004ac6' }} /> Hình ảnh phòng</h3>
                                <button
                                    onClick={() => setShowUrlInput(!showUrlInput)}
                                    className="text-sm px-3.5 py-1.5 rounded-lg transition font-semibold border hover:bg-[#f3f3fe]"
                                    style={{ color: '#191b23', borderColor: '#c3c6d7' }}
                                >
                                    + Thêm ảnh
                                </button>
                            </div>

                            {showUrlInput && (
                                <div className="mb-4 p-3 rounded-xl border flex flex-col gap-2" style={{ backgroundColor: '#f3f3fe', borderColor: '#c3c6d7' }}>
                                    <div className="flex gap-2 items-center">
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="flex-1 text-sm file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:cursor-pointer"
                                            style={{ color: '#191b23' }}
                                            onChange={handleFileChange}
                                        />
                                        {isUploading && <div className="text-sm font-medium animate-pulse" style={{ color: '#004ac6' }}>Đang tải lên...</div>}
                                    </div>
                                    <div className="text-xs text-center" style={{ color: '#737686' }}>HOẶC</div>
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            placeholder="Dán đường dẫn ảnh (URL) trực tiếp..."
                                            className="flex-1 border rounded-lg px-3 py-2 text-sm focus:ring-2 outline-none"
                                            style={{ borderColor: '#c3c6d7' }}
                                            value={newImageUrl}
                                            onChange={(e) => setNewImageUrl(e.target.value)}
                                        />
                                        <button onClick={handleAddImage} disabled={isUploading} className="text-white px-4 py-2 rounded-lg text-sm font-semibold hover:opacity-90 disabled:opacity-50" style={{ backgroundColor: '#2563eb' }}>Lưu</button>
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                {(isEditing ? editForm.images : images).map((img, idx) => (
                                    <div key={idx} className="group relative aspect-[4/3] rounded-xl overflow-hidden border" style={{ backgroundColor: '#f3f3fe', borderColor: '#c3c6d7' }}>
                                        <img src={img} alt={`Room ${idx}`} className="w-full h-full object-cover" />
                                        {(isEditing || activeTab === 'images') && (
                                            <button
                                                onClick={() => handleDeleteImage(img)}
                                                aria-label="Xóa ảnh"
                                                className="absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all"
                                                style={{ backgroundColor: 'rgba(12,26,58,0.75)', color: '#ffffff' }}
                                            >
                                                <X size={14} />
                                            </button>
                                        )}
                                    </div>
                                ))}
                                {isEditing && (
                                    <button
                                        type="button"
                                        onClick={() => setShowUrlInput(true)}
                                        className="rounded-xl border-2 border-dashed aspect-[4/3] flex flex-col items-center justify-center gap-1.5 transition-all hover:bg-[#f3f3fe]"
                                        style={{ borderColor: '#c3c6d7', color: '#737686' }}
                                    >
                                        <Plus size={22} />
                                        <span className="text-xs font-semibold">Thêm ảnh</span>
                                    </button>
                                )}
                                {!isEditing && images.length === 0 && (
                                    <div className="col-span-full py-12 flex flex-col items-center justify-center border-2 border-dashed rounded-xl" style={{ borderColor: '#c3c6d7', color: '#737686', backgroundColor: 'rgba(243,243,254,0.5)' }}>
                                        <ImageIcon size={48} className="mb-2 opacity-30" />
                                        <p>Chưa có hình ảnh nào</p>
                                        <p className="text-xs">Thêm ảnh để kích hoạt tính năng Virtual Tour sau này</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

const BuildingDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const { currentBuilding, rooms } = useSelector((state) => state.properties);
    const { user } = useSelector((state) => state.auth);

    const [showAddRoom, setShowAddRoom] = useState(false);
    const [selectedRoom, setSelectedRoom] = useState(null); // For Modal
    const [editRoomDirect, setEditRoomDirect] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const [statusFilter, setStatusFilter] = useState('all');
    const [floorFilter, setFloorFilter] = useState('all');
    const [roomSearch, setRoomSearch] = useState('');
    const [viewMode, setViewMode] = useState('grid');
    const [showEditBuilding, setShowEditBuilding] = useState(false);
    const [buildingForm, setBuildingForm] = useState({ name: '', address: '', type: 'room', totalFloors: 1, description: '' });
    const [isSavingBuilding, setIsSavingBuilding] = useState(false);
    const [listingRoom, setListingRoom] = useState(null);

    const openCreateListing = (room) => {
        setSelectedRoom(null);
        setListingRoom(room);
    };

    useEffect(() => {
        notificationService.getNotifications()
            .then((list) => setUnreadCount((list || []).filter((n) => !n.is_read).length))
            .catch(() => {});
    }, []);

    // Room Form State
    const [newRoom, setNewRoom] = useState({
        roomNumber: '',
        floor: 1,
        area: 20,
        basePrice: 3000000,
        electricityPrice: 3500, // Mặc định 3.5k
        waterPrice: 15000,     // Mặc định 15k
        servicePrice: 100000,   // Mặc định 100k
        description: '',
        bedrooms: '',
        bathrooms: '',
        max_occupants: '',
        max_vehicles: '',
        allow_electric_vehicle: 1,
        furniture_level: 'Nội thất cơ bản',
        status: 'available',
        has_ac: 0,
        has_water_heater: 0,
        has_parking: 0,
        has_wifi: 0,
        has_balcony: 0,
        has_private_bathroom: 0,
        has_window: 0,
        selectedAmenities: [], // IDs of selected amenities
        amenities: {}, // Structured details
        images: []
    });

    const [extractedDescData, setExtractedDescData] = useState({});
    const [showMoreRoomSpecs, setShowMoreRoomSpecs] = useState(false);

    const [isCreating, setIsCreating] = useState(false);

    const handleRoomImageUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const res = await propertyService.uploadImage(file);
            setNewRoom(prev => ({
                ...prev,
                images: [...prev.images, res.url]
            }));
        } catch (err) {
            alert('Upload ảnh thất bại');
        }
    };

    const removeRoomImage = (url) => {
        setNewRoom(prev => ({
            ...prev,
            images: prev.images.filter(img => img !== url)
        }));
    };

    useEffect(() => {
        dispatch(getBuilding(id));
        dispatch(getRooms(id));
    }, [dispatch, id]);

    const handleCreateRoom = async (e) => {
        e.preventDefault();

        // Validation
        if (newRoom.electricityPrice <= 0) {
            alert('Giá điện phải lớn hơn 0đ/kWh');
            return;
        }
        if (newRoom.waterPrice <= 0) {
            alert('Giá nước phải lớn hơn 0đ');
            return;
        }
        if (newRoom.images.length < 3) {
            alert('Yêu cầu chụp ít nhất 3 ảnh phòng!');
            return;
        }

        setIsCreating(true);
        try {
            await dispatch(createRoom({ ...newRoom, buildingId: id }));
            dispatch(getRooms(id));
            setShowAddRoom(false);
            setNewRoom({
                roomNumber: '', floor: 1, area: 20, basePrice: 3000000,
                electricityPrice: 3500, waterPrice: 15000, servicePrice: 100000,
                description: '', bedrooms: '', bathrooms: '', max_occupants: '', max_vehicles: '', allow_electric_vehicle: 1,
                furniture_level: 'Nội thất cơ bản', status: 'available', has_ac: 0, has_water_heater: 0,
                has_parking: 0, has_wifi: 0, has_balcony: 0, has_private_bathroom: 0, has_window: 0,
                selectedAmenities: [], amenities: {}, images: []
            });
            setExtractedDescData({});
        } catch (err) {
            alert('Lỗi tạo phòng');
        } finally {
            setIsCreating(false);
        }
    };

    const handleUpdateRoom = async (roomId, data) => {
        await dispatch(updateRoom({ roomId, roomData: data }));
        dispatch(getRooms(id)); // Refresh list
    };

    const openEditBuilding = () => {
        setBuildingForm({
            name: currentBuilding?.name || '',
            address: currentBuilding?.address || '',
            type: currentBuilding?.type || 'room',
            totalFloors: currentBuilding?.total_floors || 1,
            description: currentBuilding?.description || '',
            coordinates: typeof currentBuilding?.coordinates === 'string'
                ? JSON.parse(currentBuilding.coordinates)
                : currentBuilding?.coordinates || null
        });
        setShowEditBuilding(true);
    };

    const handleSaveBuilding = async (e) => {
        e.preventDefault();
        setIsSavingBuilding(true);
        try {
            const result = await dispatch(updateBuilding({ buildingId: id, buildingData: buildingForm }));
            if (result.meta.requestStatus === 'fulfilled') {
                setShowEditBuilding(false);
                dispatch(getBuilding(id));
            } else {
                alert(result.payload || 'Không thể cập nhật tòa nhà.');
            }
        } finally {
            setIsSavingBuilding(false);
        }
    };

    if (!currentBuilding) return <div className="p-10 text-center">Đang tải...</div>;

    const floors = [...new Set(rooms.map(r => r.floor))].sort((a, b) => a - b);
    const statusCounts = {
        all: rooms.length,
        occupied: rooms.filter(r => r.status === 'occupied').length,
        available: rooms.filter(r => r.status === 'available').length,
        maintenance: rooms.filter(r => r.status === 'maintenance').length,
        deposited: rooms.filter(r => r.status === 'deposited').length,
    };
    const search = roomSearch.trim().toLowerCase();
    const filteredRooms = rooms.filter(r => {
        const matchStatus = statusFilter === 'all' || r.status === statusFilter;
        const matchFloor = floorFilter === 'all' || String(r.floor) === String(floorFilter);
        const matchSearch = !search ||
            String(r.room_number).toLowerCase().includes(search) ||
            (r.tenant_name || '').toLowerCase().includes(search);
        return matchStatus && matchFloor && matchSearch;
    });

    return (
        <div className="min-h-screen pb-20 pt-20" style={{ backgroundColor: '#faf8ff', fontFamily: "'Be Vietnam Pro', sans-serif" }}>
            <TopAppBar unreadCount={unreadCount} user={user} />
            <div className="max-w-[1280px] mx-auto px-4 md:px-6 space-y-6">
                {/* Breadcrumb & Back */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <nav className="flex items-center gap-2 text-sm text-[#737686]">
                        <Link to="/landlord/properties" className="hover:text-[#004ac6] transition-colors">Tòa nhà</Link>
                        <ChevronRight size={16} style={{ color: '#737686' }} />
                        <span className="text-[#191b23] font-medium">{currentBuilding.name}</span>
                    </nav>
                    <button
                        onClick={() => navigate('/landlord/properties')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm text-[#434655] hover:text-[#191b23] hover:bg-[#f3f3fe] transition-colors"
                        style={{ borderColor: '#c3c6d7' }}
                    >
                        <ArrowLeft size={16} /> Quay lại
                    </button>
                </div>

                {/* Building Overview Header Card */}
                <section className="rounded-[14px] border p-6" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                        <div className="flex items-start gap-4 min-w-0">
                            <div className="w-14 h-14 rounded-xl flex items-center justify-center shrink-0 border" style={{ backgroundColor: 'rgba(219,225,255,0.6)', color: '#004ac6', borderColor: '#dbe1ff' }}>
                                <Building2 size={30} />
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-3">
                                    <h2 className="text-[30px] font-semibold leading-[38px] text-[#191b23] break-words">{currentBuilding.name}</h2>
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] shrink-0" style={{ backgroundColor: 'rgba(37,99,235,0.1)', color: '#004ac6' }}>
                                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: '#2563eb' }} />
                                        Đang hoạt động
                                    </span>
                                </div>
                                <div className="flex items-start gap-1.5 mt-2 text-sm text-[#434655]">
                                    <MapPin size={18} className="shrink-0 mt-0.5" style={{ color: '#737686' }} />
                                    <span className="break-words">
                                        {currentBuilding.ward && currentBuilding.district
                                            ? <>{currentBuilding.ward}, {currentBuilding.district} · {currentBuilding.address}</>
                                            : currentBuilding.address}
                                    </span>
                                </div>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <button
                                onClick={openEditBuilding}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-semibold text-[#191b23] hover:bg-[#f3f3fe] transition-colors"
                                style={{ borderColor: '#c3c6d7' }}
                            >
                                <Pencil size={18} /> Chỉnh sửa tòa nhà
                            </button>
                            <button
                                onClick={() => setShowAddRoom(true)}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-semibold hover:opacity-90 transition-all"
                                style={{ backgroundColor: '#2563eb' }}
                            >
                                <Plus size={18} /> + Thêm phòng mới
                            </button>
                        </div>
                    </div>
                </section>

                {/* 4 KPI Cards */}
                <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 lg:gap-6">
                    <div className="rounded-[14px] border p-6 flex items-start justify-between" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                        <div>
                            <p className="text-sm font-medium text-[#434655]">Tổng số phòng</p>
                            <p className="text-[30px] font-semibold leading-[38px] text-[#191b23] mt-2">{currentBuilding.statistics?.totalRooms ?? rooms.length} phòng</p>
                            <p className="text-sm text-[#737686] mt-1">Trên {currentBuilding.total_floors || 1} tầng</p>
                        </div>
                        <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ backgroundColor: '#f3f3fe', color: '#394668' }}>
                            <DoorOpen size={22} />
                        </div>
                    </div>
                    <div className="rounded-[14px] border p-6 flex items-start justify-between" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                        <div>
                            <p className="text-sm font-medium text-[#434655]">Đang cho thuê</p>
                            <p className="text-[30px] font-semibold leading-[38px] text-[#191b23] mt-2">{statusCounts.occupied} phòng</p>
                            <p className="text-sm font-medium mt-1" style={{ color: '#004ac6' }}>
                                {rooms.length ? Math.round((statusCounts.occupied / rooms.length) * 100) : 0}% lấp đầy
                            </p>
                        </div>
                        <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ backgroundColor: 'rgba(219,225,255,0.6)', color: '#004ac6' }}>
                            <UserCheck size={22} />
                        </div>
                    </div>
                    <div className="rounded-[14px] border p-6 flex items-start justify-between" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                        <div>
                            <p className="text-sm font-medium text-[#434655]">Phòng trống</p>
                            <p className="text-[30px] font-semibold leading-[38px] text-[#191b23] mt-2">{statusCounts.available} phòng</p>
                            <p className="text-sm font-medium mt-1" style={{ color: '#515d81' }}>Sẵn sàng</p>
                        </div>
                        <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ backgroundColor: 'rgba(199,211,253,0.5)', color: '#515d81' }}>
                            <DoorOpen size={22} />
                        </div>
                    </div>
                    <div className="rounded-[14px] border p-6 flex items-start justify-between" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                        <div>
                            <p className="text-sm font-medium text-[#434655]">Đang bảo trì</p>
                            <p className="text-[30px] font-semibold leading-[38px] text-[#191b23] mt-2">{statusCounts.maintenance} phòng</p>
                            <p className="text-sm font-medium mt-1" style={{ color: '#943700' }}>Đang xử lý</p>
                        </div>
                        <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ backgroundColor: 'rgba(255,219,205,0.7)', color: '#943700' }}>
                            <Wrench size={22} />
                        </div>
                    </div>
                </section>

                {/* Filter & Search Toolbar */}
                <section className="rounded-[14px] border p-4 lg:p-6 space-y-4" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                    <div className="flex flex-wrap items-center gap-2 border-b pb-4" style={{ borderColor: 'rgba(195,198,215,0.6)' }}>
                        {[
                            { value: 'all', label: 'Tất cả', count: statusCounts.all },
                            { value: 'occupied', label: 'Đang thuê', count: statusCounts.occupied },
                            { value: 'available', label: 'Phòng trống', count: statusCounts.available },
                            { value: 'maintenance', label: 'Bảo trì', count: statusCounts.maintenance },
                            { value: 'deposited', label: 'Đã đặt cọc', count: statusCounts.deposited },
                        ].map(tab => (
                            <button
                                key={tab.value}
                                onClick={() => setStatusFilter(tab.value)}
                                className="px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors"
                                style={statusFilter === tab.value ? { backgroundColor: '#2563eb', color: '#ffffff' } : { backgroundColor: '#f3f3fe', color: '#434655' }}
                            >
                                {tab.label} ({tab.count})
                            </button>
                        ))}
                    </div>
                    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
                            <div className="relative flex-1 max-w-md">
                                <Search size={20} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: '#737686' }} />
                                <input
                                    type="text"
                                    value={roomSearch}
                                    onChange={(e) => setRoomSearch(e.target.value)}
                                    placeholder="Tìm theo số phòng hoặc tên khách thuê..."
                                    className="w-full pl-10 pr-4 py-2 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                    style={{ borderColor: '#c3c6d7' }}
                                />
                            </div>
                            <select
                                value={floorFilter}
                                onChange={(e) => setFloorFilter(e.target.value)}
                                className="px-3.5 py-2 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                style={{ borderColor: '#c3c6d7' }}
                            >
                                <option value="all">Tất cả tầng</option>
                                {floors.map(f => <option key={f} value={f}>Tầng {f}</option>)}
                            </select>
                        </div>
                        <div className="flex items-center gap-1 p-1 rounded-lg border self-end md:self-auto" style={{ backgroundColor: '#f3f3fe', borderColor: 'rgba(195,198,215,0.6)' }}>
                            <button
                                onClick={() => setViewMode('grid')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold transition-all"
                                style={viewMode === 'grid' ? { backgroundColor: '#ffffff', color: '#004ac6', border: '1px solid #c3c6d7' } : { color: '#434655' }}
                            >
                                <Grid3x3 size={18} /> Lưới
                            </button>
                            <button
                                onClick={() => setViewMode('table')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold transition-all"
                                style={viewMode === 'table' ? { backgroundColor: '#ffffff', color: '#004ac6', border: '1px solid #c3c6d7' } : { color: '#434655' }}
                            >
                                <Rows3 size={18} /> Bảng
                            </button>
                        </div>
                    </div>
                </section>

                {/* Map View Section */}
                {currentBuilding.coordinates && (
                    <section className="rounded-[14px] border p-6" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                        <h3 className="text-[15px] font-semibold text-[#191b23] mb-4 flex items-center gap-2"><Globe size={20} style={{ color: '#004ac6' }} /> Vị trí trên bản đồ</h3>
                        <LocationPicker
                            position={typeof currentBuilding.coordinates === 'string' ? JSON.parse(currentBuilding.coordinates) : currentBuilding.coordinates}
                            readOnly={true}
                            height="300px"
                        />
                    </section>
                )}

                {/* Room List: Grid or Table */}
                {filteredRooms.length > 0 ? (
                    viewMode === 'grid' ? (
                        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                            {filteredRooms.map(room => (
                                <RoomCard
                                    key={room.room_id}
                                    room={room}
                                    onClick={() => { setEditRoomDirect(false); setSelectedRoom(room); }}
                                    onEdit={() => { setEditRoomDirect(true); setSelectedRoom(room); }}
                                    onPostListing={openCreateListing}
                                />
                            ))}
                        </section>
                    ) : (
                        <section className="rounded-[14px] border overflow-hidden" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b text-sm text-[#434655]" style={{ backgroundColor: '#f3f3fe', borderColor: '#c3c6d7' }}>
                                            <th className="py-3.5 px-6 font-semibold">Phòng / Tầng</th>
                                            <th className="py-3.5 px-6 font-semibold">Loại & Diện tích</th>
                                            <th className="py-3.5 px-6 font-semibold">Giá thuê</th>
                                            <th className="py-3.5 px-6 font-semibold">Khách thuê hiện tại</th>
                                            <th className="py-3.5 px-6 font-semibold">Trạng thái</th>
                                            <th className="py-3.5 px-6 font-semibold text-right">Thao tác</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y" style={{ borderColor: 'rgba(195,198,215,0.5)' }}>
                                        {filteredRooms.map(room => (
                                            <RoomTableRow
                                                key={room.room_id}
                                                room={room}
                                                onClick={() => { setEditRoomDirect(false); setSelectedRoom(room); }}
                                                onEdit={() => { setEditRoomDirect(true); setSelectedRoom(room); }}
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )
                ) : (
                    <div className="text-center py-10 rounded-[14px] border border-dashed" style={{ borderColor: '#c3c6d7', color: '#737686' }}>
                        {rooms.length === 0 ? 'Chưa có phòng nào. Hãy thêm phòng mới!' : 'Không tìm thấy phòng phù hợp với bộ lọc.'}
                    </div>
                )}
            </div>

            {/* Modal: Room Detail & Gallery */}
            {selectedRoom && (
                <RoomDetailModal
                    room={selectedRoom}
                    initialEdit={editRoomDirect}
                    onClose={() => { setSelectedRoom(null); setEditRoomDirect(false); }}
                    onUpdate={handleUpdateRoom}
                    onPostListing={openCreateListing}
                />
            )}

            {/* Modal: Đăng tin cho thuê */}
            {listingRoom && (
                <CreateListingModal
                    room={listingRoom}
                    building={currentBuilding}
                    onClose={() => setListingRoom(null)}
                    onCreated={() => {
                        setListingRoom(null);
                        dispatch(getRooms(id));
                    }}
                />
            )}

            {/* Modal: Chỉnh sửa tòa nhà */}
            {showEditBuilding && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(12,26,58,0.5)' }}>
                    <div className="relative flex max-h-[90vh] w-full max-w-lg flex-col rounded-[16px] bg-white shadow-xl overflow-hidden" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
                        <div className="flex shrink-0 items-center justify-between px-6 py-4 border-b" style={{ borderColor: '#c3c6d7', backgroundColor: '#faf8ff' }}>
                            <h2 className="text-[20px] font-semibold text-[#191b23]">Chỉnh sửa tòa nhà</h2>
                            <button type="button" onClick={() => setShowEditBuilding(false)} className="p-2 hover:bg-[#f3f3fe] rounded-lg transition-colors">
                                <X style={{ color: '#737686', width: 20, height: 20 }} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveBuilding} className="min-h-0 overflow-y-auto p-6 space-y-5">
                            <div>
                                <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Tên tòa nhà</label>
                                <input
                                    type="text" required
                                    className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                    style={{ borderColor: '#c3c6d7' }}
                                    value={buildingForm.name}
                                    onChange={(e) => setBuildingForm({ ...buildingForm, name: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Địa chỉ đầy đủ</label>
                                <input
                                    type="text" required
                                    className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                    style={{ borderColor: '#c3c6d7' }}
                                    value={buildingForm.address}
                                    onChange={(e) => setBuildingForm({ ...buildingForm, address: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Vị trí bản đồ</label>
                                <AddressMapPicker
                                    {...splitAddress(buildingForm.address)}
                                    keepPin
                                    position={buildingForm.coordinates}
                                    onChange={coordinates => setBuildingForm(prev => ({ ...prev, coordinates }))}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Loại hình</label>
                                    <select
                                        className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                        style={{ borderColor: '#c3c6d7' }}
                                        value={buildingForm.type}
                                        onChange={(e) => setBuildingForm({ ...buildingForm, type: e.target.value })}
                                    >
                                        {BUILDING_TYPES.map((t) => (
                                            <option key={t.value} value={t.value}>{t.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Số tầng</label>
                                    <input
                                        type="number" min="1"
                                        className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                        style={{ borderColor: '#c3c6d7' }}
                                        value={buildingForm.totalFloors}
                                        onChange={(e) => setBuildingForm({ ...buildingForm, totalFloors: parseInt(e.target.value) || 1 })}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Mô tả</label>
                                <textarea
                                    rows={3}
                                    className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all resize-none"
                                    style={{ borderColor: '#c3c6d7' }}
                                    value={buildingForm.description}
                                    onChange={(e) => setBuildingForm({ ...buildingForm, description: e.target.value })}
                                />
                            </div>
                            <div className="flex gap-3 pt-2 border-t" style={{ borderColor: '#c3c6d7' }}>
                                <button
                                    type="button"
                                    onClick={() => setShowEditBuilding(false)}
                                    className="flex-1 px-6 py-2.5 rounded-lg border font-semibold text-[#434655] hover:bg-[#f3f3fe] transition-colors"
                                    style={{ borderColor: '#c3c6d7' }}
                                >
                                    Hủy
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSavingBuilding}
                                    className="flex-1 px-6 py-2.5 rounded-lg text-white font-semibold hover:opacity-90 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                                    style={{ backgroundColor: '#2563eb' }}
                                >
                                    {isSavingBuilding ? <Loader size={16} className="animate-spin" /> : <Check size={16} />}
                                    Lưu thay đổi
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal: Add Room */}
            {showAddRoom && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(12,26,58,0.5)' }}>
                    <div className="relative w-full max-w-5xl max-h-[92vh] rounded-[20px] bg-white shadow-xl flex flex-col overflow-hidden" style={{ fontFamily: "'Be Vietnam Pro', sans-serif" }}>
                        {/* Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b shrink-0" style={{ borderColor: '#c3c6d7', backgroundColor: '#faf8ff' }}>
                            <div>
                                <p className="text-[11.5px] font-semibold text-[#737686] uppercase tracking-wider">{currentBuilding?.name || 'Tòa nhà'}</p>
                                <h2 className="text-[20px] font-semibold text-[#191b23]">Thêm phòng mới</h2>
                            </div>
                            <button type="button" onClick={() => setShowAddRoom(false)} className="p-2 hover:bg-[#f3f3fe] rounded-lg transition-colors">
                                <X style={{ color: '#737686', width: 20, height: 20 }} />
                            </button>
                        </div>

                        <form onSubmit={handleCreateRoom} className="flex-1 overflow-y-auto">
                            <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                                {/* LEFT COLUMN */}
                                <div className="lg:col-span-7 space-y-6">
                                    {/* Card: Thông tin cơ bản */}
                                    <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                        <div className="flex items-center gap-2.5 mb-5 pb-4 border-b" style={{ borderColor: '#c3c6d7' }}>
                                            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: '#dbe1ff' }}>
                                                <Building2 style={{ color: '#004ac6', width: 18, height: 18 }} />
                                            </div>
                                            <div>
                                                <h3 className="text-[15px] font-semibold text-[#191b23]">Thông tin cơ bản</h3>
                                                <p className="text-[12px] text-[#737686]">Số phòng, tầng và diện tích</p>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-5 mb-5">
                                            <div>
                                                <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Số phòng</label>
                                                <input
                                                    type="text" required placeholder="P.101"
                                                    className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                    style={{ borderColor: '#c3c6d7' }}
                                                    value={newRoom.roomNumber}
                                                    onChange={(e) => setNewRoom({ ...newRoom, roomNumber: e.target.value })}
                                                />
                                            </div>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div>
                                                    <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Tầng</label>
                                                    <input
                                                        type="number" required
                                                        className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                        style={{ borderColor: '#c3c6d7' }}
                                                        value={newRoom.floor || ''}
                                                        onChange={(e) => {
                                                            const val = e.target.value === '' ? '' : parseInt(e.target.value);
                                                            setNewRoom({ ...newRoom, floor: val });
                                                        }}
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[13px] font-semibold text-[#191b23] mb-1.5">Diện tích</label>
                                                    <input
                                                        type="number" required
                                                        className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                        style={{ borderColor: '#c3c6d7' }}
                                                        value={newRoom.area || ''}
                                                        onChange={(e) => {
                                                            const val = e.target.value === '' ? '' : parseFloat(e.target.value);
                                                            setNewRoom({ ...newRoom, area: val });
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        {/* Thông tin cấu trúc thích ứng theo loại hình BĐS */}
                                        <div className="rounded-lg p-4 space-y-4" style={{ backgroundColor: '#f3f3fe' }}>
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[#434655]">
                                                    Đặc trưng phòng · {getBuildingTypeLabel(currentBuilding?.type)}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowMoreRoomSpecs(!showMoreRoomSpecs)}
                                                    className="text-[11.5px] font-bold hover:underline"
                                                    style={{ color: '#004ac6' }}
                                                >
                                                    {showMoreRoomSpecs ? 'Thu gọn' : 'Thêm thông số chi tiết'}
                                                </button>
                                            </div>

                                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                                {/* Mức độ nội thất */}
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5">Mức nội thất</label>
                                                    <select
                                                        value={newRoom.furniture_level}
                                                        onChange={(e) => setNewRoom({ ...newRoom, furniture_level: e.target.value })}
                                                        className="w-full bg-white border rounded-lg px-3 py-2.5 text-xs font-semibold text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                        style={{ borderColor: '#c3c6d7' }}
                                                    >
                                                        <option value="Không nội thất">Không nội thất (phòng trống)</option>
                                                        <option value="Nội thất cơ bản">Nội thất cơ bản</option>
                                                        <option value="Nội thất đầy đủ">Nội thất đầy đủ (Full đồ)</option>
                                                    </select>
                                                </div>

                                                {/* Các trường theo loại BĐS */}
                                                {(currentBuilding?.type === 'house' || currentBuilding?.type === 'apartment' || currentBuilding?.type === 'mini_apartment' || showMoreRoomSpecs) && (
                                                    <div>
                                                        <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5">Số phòng ngủ</label>
                                                        <input
                                                            type="number" min="0" max="10" placeholder="1"
                                                            className="w-full bg-white border rounded-lg px-3 py-2.5 text-xs font-semibold text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                            style={{ borderColor: '#c3c6d7' }}
                                                            value={newRoom.bedrooms}
                                                            onChange={(e) => setNewRoom({ ...newRoom, bedrooms: e.target.value })}
                                                        />
                                                    </div>
                                                )}

                                                {(currentBuilding?.type === 'house' || currentBuilding?.type === 'apartment' || showMoreRoomSpecs) && (
                                                    <div>
                                                        <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5">Số phòng tắm/WC</label>
                                                        <input
                                                            type="number" min="1" max="10" placeholder="1"
                                                            className="w-full bg-white border rounded-lg px-3 py-2.5 text-xs font-semibold text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                            style={{ borderColor: '#c3c6d7' }}
                                                            value={newRoom.bathrooms}
                                                            onChange={(e) => setNewRoom({ ...newRoom, bathrooms: e.target.value })}
                                                        />
                                                    </div>
                                                )}

                                                {(currentBuilding?.type === 'room' || currentBuilding?.type === 'mini_apartment' || showMoreRoomSpecs) && (
                                                    <div>
                                                        <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5">Sức chứa tối đa</label>
                                                        <input
                                                            type="number" min="1" max="10" placeholder="2"
                                                            className="w-full bg-white border rounded-lg px-3 py-2.5 text-xs font-semibold text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                            style={{ borderColor: '#c3c6d7' }}
                                                            value={newRoom.max_occupants}
                                                            onChange={(e) => setNewRoom({ ...newRoom, max_occupants: e.target.value })}
                                                        />
                                                    </div>
                                                )}
                                            </div>

                                            <VehicleRuleFields
                                                value={{ max_vehicles: newRoom.max_vehicles, allow_electric_vehicle: newRoom.allow_electric_vehicle }}
                                                onChange={(v) => setNewRoom({ ...newRoom, ...v })}
                                            />

                                            {/* Tiện nghi cấu trúc nhanh (Toggle Badges) */}
                                            <div className="pt-2 border-t" style={{ borderColor: '#c3c6d7' }}>
                                                <label className="block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-2">Tiện nghi phòng</label>
                                                <div className="flex flex-wrap gap-2 text-xs">
                                                    {[
                                                        { key: 'has_ac', label: 'Điều hòa', amenityId: 'air_conditioner' },
                                                        { key: 'has_private_bathroom', label: 'WC riêng khép kín' },
                                                        { key: 'has_balcony', label: 'Ban công / Lô gia' },
                                                        { key: 'has_water_heater', label: 'Bình nóng lạnh' },
                                                        { key: 'has_parking', label: 'Chỗ để xe' },
                                                        { key: 'has_wifi', label: 'Wifi Internet' },
                                                        { key: 'has_elevator', label: 'Thang máy' },
                                                        { key: 'has_window', label: 'Có cửa sổ' },
                                                    ].map((item) => {
                                                        const active = Boolean(newRoom[item.key]);
                                                        return (
                                                            <button
                                                                key={item.key}
                                                                type="button"
                                                                onClick={() => {
                                                                    const nextVal = active ? 0 : 1;
                                                                    setNewRoom(prev => {
                                                                        const updates = { [item.key]: nextVal };
                                                                        if (item.amenityId) {
                                                                            updates.selectedAmenities = nextVal
                                                                                ? [...new Set([...prev.selectedAmenities, item.amenityId])]
                                                                                : prev.selectedAmenities.filter(id => id !== item.amenityId);
                                                                        }
                                                                        return { ...prev, ...updates };
                                                                    });
                                                                }}
                                                                className="px-3 py-1.5 rounded-lg font-semibold border transition-colors"
                                                                style={active
                                                                    ? { backgroundColor: '#2563eb', borderColor: '#2563eb', color: '#ffffff' }
                                                                    : { backgroundColor: '#ffffff', borderColor: '#c3c6d7', color: '#434655' }}
                                                            >
                                                                {active ? '✓ ' : ''}{item.label}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        </div>
                                    </section>

                                    {/* Card: Giá thuê & Chi phí dịch vụ */}
                                    <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                        <div className="flex items-center gap-2.5 mb-5 pb-4 border-b" style={{ borderColor: '#c3c6d7' }}>
                                            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: '#dbe1ff' }}>
                                                <CircleDollarSign style={{ color: '#004ac6', width: 18, height: 18 }} />
                                            </div>
                                            <div>
                                                <h3 className="text-[15px] font-semibold text-[#191b23]">Giá thuê & Chi phí dịch vụ</h3>
                                                <p className="text-[12px] text-[#737686]">Đơn giá thuê hàng tháng và chi phí tiện ích đi kèm</p>
                                            </div>
                                        </div>

                                        <div className="mb-5">
                                            <label className="block text-[13px] font-semibold mb-1.5" style={{ color: '#004ac6' }}>Giá thuê / tháng</label>
                                            <div className="relative">
                                                <input
                                                    type="number" required
                                                    className="w-full pl-4 pr-14 py-3.5 rounded-lg border text-lg font-bold focus:outline-none focus:ring-2 transition-all"
                                                    style={{ borderColor: '#dbe1ff', backgroundColor: '#f3f3fe', color: '#004ac6' }}
                                                    value={newRoom.basePrice || ''}
                                                    onChange={(e) => {
                                                        const val = e.target.value === '' ? '' : parseFloat(e.target.value);
                                                        setNewRoom({ ...newRoom, basePrice: val });
                                                    }}
                                                />
                                                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-[#737686]">VNĐ</span>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-3 gap-4">
                                            <div>
                                                <label className="flex items-center gap-1 text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5"><Zap size={12} style={{ color: '#f59e0b' }} /> Điện (đ/kWh)</label>
                                                <input
                                                    type="number" required
                                                    className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                    style={{ borderColor: '#c3c6d7' }}
                                                    value={newRoom.electricityPrice || ''}
                                                    onChange={(e) => setNewRoom({ ...newRoom, electricityPrice: parseFloat(e.target.value) || 0 })}
                                                />
                                            </div>
                                            <div>
                                                <label className="flex items-center gap-1 text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5"><Droplets size={12} style={{ color: '#004ac6' }} /> Nước (đ/m³)</label>
                                                <input
                                                    type="number" required
                                                    className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                    style={{ borderColor: '#c3c6d7' }}
                                                    value={newRoom.waterPrice || ''}
                                                    onChange={(e) => setNewRoom({ ...newRoom, waterPrice: parseFloat(e.target.value) || 0 })}
                                                />
                                            </div>
                                            <div>
                                                <label className="flex items-center gap-1 text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5"><CircleDollarSign size={12} style={{ color: '#16a34a' }} /> Dịch vụ (đ/người/tháng)</label>
                                                <input
                                                    type="number" required
                                                    className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all"
                                                    style={{ borderColor: '#c3c6d7' }}
                                                    value={newRoom.servicePrice || ''}
                                                    onChange={(e) => setNewRoom({ ...newRoom, servicePrice: parseFloat(e.target.value) || 0 })}
                                                />
                                            </div>
                                        </div>
                                    </section>

                                    {/* Card: Mô tả & Ghi chú thêm */}
                                    <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                        <div className="flex items-center gap-2.5 mb-4">
                                            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: '#dbe1ff' }}>
                                                <FileText style={{ color: '#004ac6', width: 18, height: 18 }} />
                                            </div>
                                            <div>
                                                <h3 className="text-[15px] font-semibold text-[#191b23]">Mô tả & Ghi chú thêm</h3>
                                                <p className="text-[12px] text-[#737686]">Tùy chọn — hệ thống có thể tự nhận diện thông số từ mô tả</p>
                                            </div>
                                        </div>
                                        <textarea
                                            rows={3}
                                            placeholder="Ví dụ: Phòng tầng 3 rộng 25m2 full nội thất, có điều hòa, nóng lạnh, ban công thoáng, WC riêng..."
                                            className="w-full px-3.5 py-2.5 rounded-lg border text-sm text-[#191b23] focus:outline-none focus:ring-2 transition-all resize-none"
                                            style={{ borderColor: '#c3c6d7' }}
                                            value={newRoom.description}
                                            onChange={(e) => {
                                                const desc = e.target.value;
                                                setNewRoom(prev => ({ ...prev, description: desc }));
                                                if (desc.trim().length > 10) {
                                                    const extracted = extractFromDescription(desc, newRoom);
                                                    setExtractedDescData(extracted);
                                                } else {
                                                    setExtractedDescData({});
                                                }
                                            }}
                                        />

                                        {/* Giao diện xem lại và xác nhận trích xuất từ description */}
                                        {Object.keys(extractedDescData).length > 0 && (
                                            <div className="mt-3 p-3 rounded-lg border" style={{ backgroundColor: '#f3f3fe', borderColor: '#c3c6d7' }}>
                                                <div className="flex items-center justify-between mb-2">
                                                    <span className="text-[12px] font-bold text-[#191b23]">
                                                        Thông số nhận diện từ mô tả:
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const updates = {};
                                                            if (extractedDescData.area_m2 && !newRoom.area) updates.area = extractedDescData.area_m2.value;
                                                            if (extractedDescData.floor && !newRoom.floor) updates.floor = extractedDescData.floor.value;
                                                            if (extractedDescData.bedrooms && !newRoom.bedrooms) updates.bedrooms = extractedDescData.bedrooms.value;
                                                            if (extractedDescData.bathrooms && !newRoom.bathrooms) updates.bathrooms = extractedDescData.bathrooms.value;
                                                            if (extractedDescData.max_occupants && !newRoom.max_occupants) updates.max_occupants = extractedDescData.max_occupants.value;
                                                            if (extractedDescData.furniture_level) updates.furniture_level = extractedDescData.furniture_level.value;
                                                            if (extractedDescData.has_ac !== undefined) updates.has_ac = extractedDescData.has_ac.value;
                                                            if (extractedDescData.has_water_heater !== undefined) updates.has_water_heater = extractedDescData.has_water_heater.value;
                                                            if (extractedDescData.has_parking !== undefined) updates.has_parking = extractedDescData.has_parking.value;
                                                            if (extractedDescData.has_wifi !== undefined) updates.has_wifi = extractedDescData.has_wifi.value;
                                                            if (extractedDescData.has_balcony !== undefined) updates.has_balcony = extractedDescData.has_balcony.value;
                                                            if (extractedDescData.has_private_bathroom !== undefined) updates.has_private_bathroom = extractedDescData.has_private_bathroom.value;

                                                            setNewRoom(prev => ({ ...prev, ...updates }));
                                                            setExtractedDescData({});
                                                        }}
                                                        className="text-[11px] font-bold text-[#434655] bg-white px-2.5 py-1 rounded-lg border hover:bg-[#2563eb] hover:text-white hover:border-[#2563eb] transition-colors"
                                                        style={{ borderColor: '#c3c6d7' }}
                                                    >
                                                        Áp dụng vào form
                                                    </button>
                                                </div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {Object.entries(extractedDescData).map(([key, item]) => (
                                                        <span key={key} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white text-[11px] font-medium text-[#434655] border" style={{ borderColor: '#c3c6d7' }}>
                                                            ✓ {item.label}: <strong>{item.display}</strong>
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </section>

                                    {/* Widget tham khảo giá thuê theo thị trường từ dữ liệu phòng đang nhập */}
                                    <AiPriceSuggestionWidget
                                        variant="market"
                                        initialData={{
                                            address_full: currentBuilding?.address_full || currentBuilding?.address,
                                            address: currentBuilding?.address_full || currentBuilding?.address,
                                            district: currentBuilding?.district,
                                            ward: currentBuilding?.ward,
                                            area: newRoom.area,
                                            area_m2: newRoom.area,
                                            floor: newRoom.floor,
                                            bedrooms: newRoom.bedrooms,
                                            bathrooms: newRoom.bathrooms,
                                            max_occupants: newRoom.max_occupants,
                                            furniture_level: newRoom.furniture_level,
                                            has_ac: newRoom.has_ac || (newRoom.selectedAmenities.includes('air_conditioner') ? 1 : 0),
                                            has_water_heater: newRoom.has_water_heater,
                                            has_parking: newRoom.has_parking,
                                            has_wifi: newRoom.has_wifi,
                                            has_balcony: newRoom.has_balcony,
                                            has_private_bathroom: newRoom.has_private_bathroom,
                                            has_elevator: newRoom.has_elevator !== undefined ? newRoom.has_elevator : currentBuilding?.has_elevator,
                                            total_floors: currentBuilding?.total_floors,
                                            amenities: newRoom.selectedAmenities,
                                            type: currentBuilding?.type,
                                            room_type: currentBuilding?.type || 'Phòng trọ',
                                            title: newRoom.roomNumber ? `Phòng ${newRoom.roomNumber}` : '',
                                            description: newRoom.description,
                                        }}
                                        currentPrice={newRoom.basePrice}
                                        onApplyPrice={(suggestedPrice) => {
                                            setNewRoom(prev => ({ ...prev, basePrice: suggestedPrice }));
                                        }}
                                        onFeaturesChange={(key, val) => {
                                            setNewRoom(prev => {
                                                const updates = { [key]: val };
                                                if (key === 'has_ac') {
                                                    updates.selectedAmenities = val === 1
                                                        ? [...new Set([...prev.selectedAmenities, 'air_conditioner'])]
                                                        : prev.selectedAmenities.filter(id => id !== 'air_conditioner');
                                                }
                                                return { ...prev, ...updates };
                                            });
                                        }}
                                    />
                                </div>

                                {/* RIGHT COLUMN */}
                                <div className="lg:col-span-5 space-y-6">
                                    {/* Card: Trạng thái phòng */}
                                    <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                        <h3 className="text-[15px] font-semibold text-[#191b23] mb-1">Trạng thái phòng</h3>
                                        <p className="text-[12px] text-[#737686] mb-4">Tình trạng ban đầu khi khởi tạo phòng</p>
                                        <div className="space-y-2.5">
                                            {[
                                                { value: 'available', label: 'Sẵn sàng cho thuê', dot: '#2563eb' },
                                                { value: 'maintenance', label: 'Đang bảo trì', dot: '#f59e0b' },
                                            ].map(opt => (
                                                <label
                                                    key={opt.value}
                                                    className="cursor-pointer flex items-center justify-between p-3 rounded-lg border transition-all"
                                                    style={newRoom.status === opt.value
                                                        ? { borderColor: '#2563eb', backgroundColor: 'rgba(219,225,255,0.3)' }
                                                        : { borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <input
                                                            type="radio" name="room_status" value={opt.value}
                                                            checked={newRoom.status === opt.value}
                                                            onChange={() => setNewRoom({ ...newRoom, status: opt.value })}
                                                            style={{ accentColor: '#2563eb' }}
                                                        />
                                                        <span className="text-sm font-medium text-[#191b23]">{opt.label}</span>
                                                    </div>
                                                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: opt.dot }} />
                                                </label>
                                            ))}
                                        </div>
                                    </section>

                                    {/* Card: Hình ảnh phòng */}
                                    <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                        <div className="flex items-center justify-between mb-1">
                                            <h3 className="text-[15px] font-semibold text-[#191b23]">Ảnh thực tế phòng</h3>
                                            <span className="text-[11px] font-bold" style={{ color: newRoom.images.length >= 3 ? '#16a34a' : '#f59e0b' }}>
                                                {newRoom.images.length}/3 ảnh
                                            </span>
                                        </div>
                                        <p className="text-[12px] text-[#737686] mb-4">Yêu cầu tối thiểu 3 ảnh thực tế</p>
                                        <div className="grid grid-cols-3 gap-3">
                                            {newRoom.images.map((img, idx) => (
                                                <div key={idx} className="relative aspect-square group rounded-lg overflow-hidden border" style={{ borderColor: '#c3c6d7' }}>
                                                    <img src={img} className="w-full h-full object-cover" alt="room" />
                                                    <button
                                                        type="button"
                                                        onClick={() => removeRoomImage(img)}
                                                        className="absolute top-1 right-1 w-6 h-6 rounded-full text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                                        style={{ backgroundColor: 'rgba(12,26,58,0.7)' }}
                                                    >
                                                        <Trash2 size={12} />
                                                    </button>
                                                </div>
                                            ))}
                                            <label className="aspect-square border-2 border-dashed rounded-lg flex flex-col items-center justify-center cursor-pointer hover:bg-[#f3f3fe] transition-colors text-[#737686] group" style={{ borderColor: '#c3c6d7' }}>
                                                <Plus size={22} className="group-hover:scale-110 transition-transform" />
                                                <span className="text-[10px] font-bold mt-1">Thêm ảnh</span>
                                                <input type="file" className="hidden" accept="image/*" onChange={handleRoomImageUpload} />
                                            </label>
                                        </div>
                                    </section>

                                    {/* Card: Tóm tắt */}
                                    <section className="rounded-xl border p-6" style={{ borderColor: '#c3c6d7' }}>
                                        <h3 className="text-[15px] font-semibold text-[#191b23] mb-4">Tóm tắt thông tin</h3>
                                        <div className="space-y-3 text-sm">
                                            <div className="flex justify-between py-1.5 border-b" style={{ borderColor: '#c3c6d7' }}>
                                                <span className="text-[#737686]">Tòa nhà</span>
                                                <span className="font-medium text-[#191b23] text-right">{currentBuilding?.name || '—'}</span>
                                            </div>
                                            <div className="flex justify-between py-1.5 border-b" style={{ borderColor: '#c3c6d7' }}>
                                                <span className="text-[#737686]">Phòng</span>
                                                <span className="font-medium text-[#191b23]">{newRoom.roomNumber || '—'} (Tầng {newRoom.floor || '-'})</span>
                                            </div>
                                            <div className="flex justify-between py-1.5 border-b" style={{ borderColor: '#c3c6d7' }}>
                                                <span className="text-[#737686]">Diện tích</span>
                                                <span className="font-medium text-[#191b23]">{newRoom.area || '-'} m²</span>
                                            </div>
                                            <div className="flex justify-between py-1.5 border-b" style={{ borderColor: '#c3c6d7' }}>
                                                <span className="text-[#737686]">Giá thuê</span>
                                                <span className="font-bold" style={{ color: '#004ac6' }}>{newRoom.basePrice ? Number(newRoom.basePrice).toLocaleString('vi-VN') : 0} đ/tháng</span>
                                            </div>
                                            <div className="flex justify-between items-center pt-1.5">
                                                <span className="text-[#737686]">Trạng thái</span>
                                                <span className="px-2.5 py-1 rounded-full font-semibold text-[11.5px]" style={{ backgroundColor: '#dbe1ff', color: '#004ac6' }}>
                                                    {newRoom.status === 'maintenance' ? 'Đang bảo trì' : 'Sẵn sàng cho thuê'}
                                                </span>
                                            </div>
                                        </div>
                                    </section>
                                </div>
                            </div>

                            {/* Sticky footer */}
                            <div className="sticky bottom-0 border-t px-6 py-4 flex items-center justify-end gap-3" style={{ borderColor: '#c3c6d7', backgroundColor: '#ffffff' }}>
                                <button
                                    type="button"
                                    onClick={() => setShowAddRoom(false)}
                                    className="px-4 py-2.5 rounded-lg font-semibold text-sm text-[#434655] hover:bg-[#f3f3fe] transition-colors"
                                >
                                    Hủy bỏ
                                </button>
                                <button
                                    type="submit"
                                    disabled={isCreating || newRoom.images.length < 3}
                                    className="px-6 py-2.5 rounded-lg text-white font-semibold text-sm hover:opacity-90 disabled:opacity-50 transition-all flex items-center gap-2"
                                    style={{ backgroundColor: '#2563eb' }}
                                >
                                    {isCreating ? <Loader size={18} className="animate-spin" /> : <Check size={18} />}
                                    {isCreating ? 'Đang lưu...' : 'Lưu & Khởi tạo phòng'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default BuildingDetail;
