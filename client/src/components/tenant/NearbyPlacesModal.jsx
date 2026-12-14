import { useEffect, useMemo, useRef, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Circle, MapContainer, Marker, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Footprints, GraduationCap, Hospital, Landmark, Loader2, MapPin, Pill, ShoppingCart, Store, X } from 'lucide-react';
import api from '../../services/api';
import { MAP_TILES } from '../../utils/mapTiles';

const CATEGORIES = [
    { key: 'school', label: 'Trường học', icon: GraduationCap },
    { key: 'hospital', label: 'Bệnh viện', icon: Hospital },
    { key: 'market', label: 'Chợ, siêu thị', icon: ShoppingCart },
    { key: 'convenience', label: 'Cửa hàng tiện lợi', icon: Store },
    { key: 'pharmacy', label: 'Nhà thuốc', icon: Pill },
    { key: 'bank', label: 'Ngân hàng', icon: Landmark },
];

const markerIcon = (Icon, tone, size) => L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: renderToStaticMarkup(
        <span className={`flex h-full w-full items-center justify-center rounded-full border border-white shadow-md ${tone}`}>
            <Icon size={size * 0.55} />
        </span>,
    ),
});

const ROOM_ICON = markerIcon(MapPin, 'bg-[#e11d48] text-white', 44);
const PLACE_ICONS = Object.fromEntries(CATEGORIES.map(({ key, icon }) => [key, {
    plain: markerIcon(icon, 'bg-white text-[#191b23]', 32),
    selected: markerIcon(icon, 'bg-[#191b23] text-white', 38),
}]));

const formatDistance = meters => (meters < 1000 ? `${meters}m` : `${(meters / 1000).toFixed(1).replace('.', ',')}km`);

// Frames the room with its closest places, then follows whichever one is picked.
const MapView = ({ center, places, selected }) => {
    const map = useMap();

    useEffect(() => {
        const points = [center, ...places.slice(0, 10).map(place => [place.lat, place.lng])];
        map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 16 });
    }, [map, center, places]);

    useEffect(() => {
        if (selected) map.flyTo([selected.lat, selected.lng], Math.max(map.getZoom(), 17), { duration: 0.6 });
    }, [map, selected]);

    return null;
};

// A native modal dialog gives the focus trap, Escape to close and focus return.
const NearbyPlacesModal = ({ roomId, roomName, onClose }) => {
    const dialogRef = useRef(null);
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [category, setCategory] = useState(CATEGORIES[0].key);
    const [selectedId, setSelectedId] = useState(null);

    useEffect(() => {
        if (!dialogRef.current.open) dialogRef.current.showModal();
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = ''; };
    }, []);

    useEffect(() => {
        let ignore = false;
        api.get(`/listings/room/${roomId}/nearby`)
            .then(response => { if (!ignore) setData(response.data); })
            .catch(failure => {
                if (!ignore) setError(failure.response?.data?.message || 'Chưa lấy được tiện ích xung quanh. Vui lòng thử lại.');
            });
        return () => { ignore = true; };
    }, [roomId, attempt]);

    const center = useMemo(() => data && [data.center.lat, data.center.lng], [data]);
    const places = useMemo(() => data?.places.filter(place => place.category === category) ?? [], [data, category]);
    const selected = places.find(place => place.id === selectedId);
    const active = CATEGORIES.find(item => item.key === category);
    const ActiveIcon = active.icon;

    const retry = () => {
        setError('');
        setAttempt(value => value + 1);
    };

    return (
        <dialog
            ref={dialogRef}
            aria-label="Tiện ích xung quanh"
            onClose={onClose}
            onClick={e => { if (e.target === e.currentTarget) dialogRef.current.close(); }}
            className="m-auto h-[90vh] max-h-none w-[calc(100%-1rem)] max-w-6xl flex-col overflow-hidden rounded-[14px] bg-white p-0 shadow-lg backdrop:bg-[#0c1a3a]/50 open:flex"
        >
            <div className="relative flex shrink-0 items-center justify-center border-b border-[#c3c6d7] px-14 py-3">
                <button type="button" onClick={() => dialogRef.current.close()} aria-label="Đóng" className="absolute left-3 flex h-9 w-9 items-center justify-center rounded-full border border-[#191b23] text-[#191b23] hover:bg-[#f3f3fe]">
                    <X size={18} />
                </button>
                <div className="min-w-0 text-center">
                    <h2 className="text-[18px] font-semibold text-[#191b23]">Tiện ích xung quanh</h2>
                    {roomName && <p className="truncate text-[12px] text-[#737686]">{roomName}</p>}
                </div>
            </div>

            <div className="flex shrink-0 gap-2 overflow-x-auto px-4 py-3">
                {CATEGORIES.map(item => {
                    const Icon = item.icon;
                    return (
                        <button
                            key={item.key}
                            type="button"
                            aria-pressed={category === item.key}
                            onClick={() => { setCategory(item.key); setSelectedId(null); }}
                            className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[14px] font-medium ${category === item.key ? 'bg-[#191b23] text-white' : 'bg-[#f3f3fe] text-[#191b23] hover:bg-[#ededf9]'}`}
                        >
                            <Icon size={16} />
                            {item.label}
                        </button>
                    );
                })}
            </div>

            {!data ? (
                <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-[14px] text-[#434655]">
                    {error ? (
                        <>
                            <p>{error}</p>
                            <button type="button" onClick={retry} className="rounded-[8px] bg-[#004ac6] px-4 py-2 font-medium text-white hover:bg-[#2563eb]">Thử lại</button>
                        </>
                    ) : (
                        <>
                            <Loader2 size={28} className="animate-spin text-[#004ac6]" />
                            <p>Đang tìm tiện ích trong bán kính 2 km…</p>
                        </>
                    )}
                </div>
            ) : (
                <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 md:flex-row">
                    <div className="h-[45%] shrink-0 overflow-hidden rounded-[14px] border border-[#c3c6d7] md:h-full md:flex-1 md:shrink">
                        <MapContainer center={center} zoom={15} className="h-full w-full">
                            <TileLayer {...MAP_TILES} />
                            <Circle center={center} radius={data.radius} interactive={false} pathOptions={{ color: '#004ac6', weight: 1, fillOpacity: 0.03 }} />
                            <Marker position={center} icon={ROOM_ICON} title="Vị trí phòng" zIndexOffset={1000} />
                            {places.map(place => (
                                <Marker
                                    key={place.id}
                                    position={[place.lat, place.lng]}
                                    icon={PLACE_ICONS[place.category][place.id === selectedId ? 'selected' : 'plain']}
                                    title={place.name}
                                    zIndexOffset={place.id === selectedId ? 900 : 0}
                                    eventHandlers={{ click: () => setSelectedId(place.id) }}
                                >
                                    {place.id === selectedId && <Tooltip permanent direction="top" offset={[0, -18]}>{place.name}</Tooltip>}
                                </Marker>
                            ))}
                            <MapView center={center} places={places} selected={selected} />
                        </MapContainer>
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col md:w-[340px] md:flex-none">
                        <p className="shrink-0 px-1 py-1 text-[14px] text-[#737686]">
                            {places.length}{data.more?.includes(category) ? '+' : ''} tiện ích xung quanh
                        </p>
                        <ul key={category} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                            {places.map(place => (
                                <li key={place.id}>
                                    <button
                                        type="button"
                                        aria-pressed={place.id === selectedId}
                                        onClick={() => setSelectedId(place.id)}
                                        className={`flex w-full items-center gap-3 rounded-[8px] px-2 py-3 text-left ${place.id === selectedId ? 'bg-[#ededf9]' : 'hover:bg-[#f3f3fe]'}`}
                                    >
                                        <ActiveIcon size={22} className="shrink-0 text-[#191b23]" />
                                        <span className="min-w-0">
                                            <span className="block text-[14px] font-semibold text-[#191b23]">{place.name}</span>
                                            <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-[#434655]">
                                                Khoảng {formatDistance(place.distance)}
                                                <span aria-hidden="true">•</span>
                                                <Footprints size={14} aria-label="đi bộ" />
                                                ~{place.walkMinutes} phút
                                            </span>
                                        </span>
                                    </button>
                                </li>
                            ))}
                            {places.length === 0 && <li className="px-2 py-3 text-[14px] text-[#737686]">Không tìm thấy {active.label.toLowerCase()} nào trong bán kính 2 km.</li>}
                        </ul>
                        <p className="shrink-0 px-1 pt-2 text-[12px] text-[#737686]">Khoảng cách tính theo đường chim bay. Dữ liệu từ OpenStreetMap.</p>
                    </div>
                </div>
            )}
        </dialog>
    );
};

export default NearbyPlacesModal;
