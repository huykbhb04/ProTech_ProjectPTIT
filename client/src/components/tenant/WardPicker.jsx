import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Loader, MapPin, Search, X } from 'lucide-react';
import { core } from '../../utils/geocodeAddress';
import { geocodeWard } from '../../utils/wardArea';

// Vietnam's current two-level units: province or city, then ward or commune.
const UNITS_URL = 'https://provinces.open-api.vn/api/v2/p/';
// Hà Nội and TP.HCM are asked for most.
const BIG_CITIES = [1, 79];

// The area button beside the logo. `value` is { ward, province, center } or null.
const WardPicker = ({ value, onChange }) => {
    const [open, setOpen] = useState(false);
    const [province, setProvince] = useState(null);
    const [query, setQuery] = useState('');
    const [list, setList] = useState({ url: null, items: [], failed: false });
    const [attempt, setAttempt] = useState(0);
    const [locating, setLocating] = useState('');
    const boxRef = useRef(null);
    const buttonRef = useRef(null);
    const searchRef = useRef(null);
    const lookup = useRef(null);

    const url = province ? `${UNITS_URL}${province.code}?depth=2` : UNITS_URL;
    const loading = list.url !== `${url}#${attempt}`;

    useEffect(() => {
        if (!open) return undefined;
        const controller = new AbortController();
        fetch(url, { signal: controller.signal })
            .then(response => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .then(data => {
                const items = Array.isArray(data)
                    ? [...data].sort((a, b) => BIG_CITIES.includes(b.code) - BIG_CITIES.includes(a.code))
                    : data.wards;
                setList({ url: `${url}#${attempt}`, items, failed: false });
            })
            .catch(() => {
                if (!controller.signal.aborted) setList({ url: `${url}#${attempt}`, items: [], failed: true });
            });
        return () => controller.abort();
    }, [open, url, attempt]);

    useEffect(() => {
        if (!open) return undefined;
        searchRef.current?.focus();
        const closeOutside = event => {
            if (!boxRef.current?.contains(event.target)) setOpen(false);
        };
        const closeOnEscape = event => {
            if (event.key !== 'Escape') return;
            setOpen(false);
            buttonRef.current?.focus();
        };
        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('keydown', closeOnEscape);
        return () => {
            document.removeEventListener('pointerdown', closeOutside);
            document.removeEventListener('keydown', closeOnEscape);
        };
    }, [open, province]);

    useEffect(() => () => lookup.current?.abort(), []);

    const close = () => {
        setOpen(false);
        buttonRef.current?.focus();
    };

    const openProvince = next => {
        setProvince(next);
        setQuery('');
    };

    const chooseWard = async ward => {
        const chosen = { ward: ward.name, province: province.name };
        close();
        lookup.current?.abort();
        const controller = new AbortController();
        lookup.current = controller;
        setLocating(chosen.ward);
        // Without a position the listings are still narrowed by province.
        const center = await geocodeWard(chosen, { signal: controller.signal }).catch(() => null);
        if (controller.signal.aborted) return;
        setLocating('');
        onChange({ ...chosen, center });
    };

    const clear = () => {
        lookup.current?.abort();
        setLocating('');
        close();
        onChange(null);
    };

    const wanted = core(query);
    const shown = loading ? [] : list.items.filter(item => core(item.name).includes(wanted));
    const label = locating || value?.ward || 'Chọn phường';
    // Phones have room for the name only.
    const shortLabel = label.replace(/^(Phường|Xã)\s+/, '');

    return (
        <div ref={boxRef} className="relative min-w-0">
            <button
                ref={buttonRef}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-label={value ? `Khu vực đang tìm: ${value.ward}, ${value.province}. Đổi khu vực` : 'Chọn phường để tìm phòng'}
                onClick={() => setOpen(current => !current)}
                className="flex max-w-full items-center gap-1.5 rounded-full bg-[#f3f3fe] px-3 py-2 text-[14px] font-semibold text-[#191b23] transition-colors hover:bg-[#e6e8fb] sm:gap-2 sm:px-4"
            >
                {locating
                    ? <Loader size={16} className="shrink-0 animate-spin text-[var(--tenant-navbar-primary)]" />
                    : <MapPin size={16} className="shrink-0 text-[var(--tenant-navbar-primary)]" />}
                <span className={`truncate sm:hidden ${value || locating ? '' : 'hidden'}`}>{shortLabel}</span>
                <span className="hidden truncate sm:inline">{label}</span>
                <ChevronDown size={14} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>

            {open && (
                <div
                    role="dialog"
                    aria-label="Chọn khu vực tìm phòng"
                    className="fixed inset-x-3 top-[68px] z-50 rounded-[14px] border border-[#c3c6d7] bg-white p-3 shadow-xl sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-[320px]"
                >
                    <div className="mb-2 flex items-center gap-2">
                        {province && (
                            <button type="button" aria-label="Chọn lại tỉnh, thành" onClick={() => openProvince(null)} className="rounded-lg p-1.5 hover:bg-[#f3f3fe]">
                                <ArrowLeft size={16} />
                            </button>
                        )}
                        <p className="min-w-0 flex-1 truncate text-[14px] font-bold text-[#191b23]">
                            {province ? province.name : 'Bạn muốn thuê ở đâu?'}
                        </p>
                        <button type="button" aria-label="Đóng" onClick={close} className="rounded-lg p-1.5 text-[#737686] hover:bg-[#f3f3fe]">
                            <X size={16} />
                        </button>
                    </div>

                    <label className="flex items-center gap-2 rounded-lg border border-[#c3c6d7] px-3 focus-within:border-[var(--tenant-navbar-primary)]">
                        <Search size={15} className="shrink-0 text-[#737686]" />
                        <input
                            ref={searchRef}
                            type="search"
                            value={query}
                            onChange={event => setQuery(event.target.value)}
                            placeholder={province ? 'Tìm phường, xã' : 'Tìm tỉnh, thành'}
                            aria-label={province ? 'Tìm phường, xã' : 'Tìm tỉnh, thành'}
                            className="w-full border-none bg-transparent py-2 text-[14px] outline-none"
                        />
                    </label>

                    <div className="mt-2 max-h-[min(320px,50vh)] overflow-y-auto">
                        {loading && <p className="py-6 text-center text-[13px] text-[#737686]">Đang tải danh sách…</p>}
                        {!loading && list.failed && (
                            <p className="py-6 text-center text-[13px] text-[#434655]">
                                Không tải được danh sách.
                                <button type="button" onClick={() => setAttempt(count => count + 1)} className="ml-2 font-semibold text-[var(--tenant-navbar-primary)] underline">Thử lại</button>
                            </p>
                        )}
                        {!loading && !list.failed && !shown.length && <p className="py-6 text-center text-[13px] text-[#737686]">Không có kết quả cho “{query}”.</p>}
                        <ul>
                            {shown.map(item => {
                                const current = province && value?.ward === item.name && value?.province === province.name;
                                return (
                                    <li key={item.code}>
                                        <button
                                            type="button"
                                            onClick={() => (province ? chooseWard(item) : openProvince(item))}
                                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[14px] hover:bg-[#f3f3fe] ${current ? 'font-bold text-[var(--tenant-navbar-primary)]' : 'text-[#191b23]'}`}
                                        >
                                            {item.name}
                                            {current && <Check size={15} className="shrink-0" />}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>

                    {value && (
                        <button type="button" onClick={clear} className="mt-2 w-full rounded-lg border border-[#c3c6d7] py-2 text-[13px] font-semibold text-[#434655] hover:bg-[#f3f3fe]">
                            Tìm ở tất cả khu vực
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default WardPicker;
