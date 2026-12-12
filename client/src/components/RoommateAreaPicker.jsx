import { useEffect, useRef, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import GooglePlaceSearch from './GooglePlaceSearch';
import { loadGoogleMaps } from '../services/googleMaps';
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const initialCenter = { lat: 20.9808, lng: 105.7877 };
const pin = L.divIcon({ className: '', html: '<div style="width:22px;height:22px;background:#2563eb;border:4px solid white;border-radius:50%;box-shadow:0 2px 10px #1d4ed866"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });

function MapEvents({ area, radius, onChange }) {
  useMapEvents({ click: e => onChange({ lat: e.latlng.lat, lng: e.latlng.lng, label: `Vị trí đã chọn: ${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}` }) });
  const map = useMap();
  const lat = area?.lat;
  const lng = area?.lng;
  useEffect(() => {
    if (Number.isFinite(lat) && Number.isFinite(lng)) map.fitBounds(L.latLng(lat, lng).toBounds(radius * 2), { padding: [20, 20], maxZoom: 15 });
  }, [lat, lng, radius, map]);
  return null;
}

function GoogleArea({ area, radius, onChange, apiKey, onStatus }) {
  const container = useRef(null);
  const mapRef = useRef(null);
  const circleRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const statusRef = useRef(onStatus);
  useEffect(() => {
    onChangeRef.current = onChange;
    statusRef.current = onStatus;
  });
  const [ready, setReady] = useState(false);
  const startingArea = useRef(area || initialCenter);

  useEffect(() => {
    let cancelled = false;
    let clickListener;
    loadGoogleMaps(apiKey).then(maps => {
      if (cancelled) return;
      const map = new maps.Map(container.current, { center: startingArea.current, zoom: 13, mapTypeControl: false, streetViewControl: false, fullscreenControl: true });
      mapRef.current = map;
      circleRef.current = new maps.Circle({ map, center: startingArea.current, radius: 0, strokeColor: '#2563eb', strokeWeight: 2, fillColor: '#2563eb', fillOpacity: 0.14, clickable: false });
      clickListener = map.addListener('click', e => onChangeRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng(), label: `Vị trí đã chọn: ${e.latLng.lat().toFixed(5)}, ${e.latLng.lng().toFixed(5)}` }));
      setReady(true);
    }).catch(err => statusRef.current(err.message));
    return () => { cancelled = true; clickListener?.remove(); circleRef.current?.setMap(null); };
  }, [apiKey]);

  useEffect(() => {
    if (!ready || !area) return;
    circleRef.current.setCenter(area);
    circleRef.current.setRadius(radius);
    mapRef.current.fitBounds(circleRef.current.getBounds(), 20);
  }, [area, radius, ready]);

  return <div ref={container} aria-label="Google Maps: chọn khu vực tìm phòng" />;
}

export default function RoommateAreaPicker({ area, radius, onChange }) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const requestRef = useRef(0);
  const abortRef = useRef(null);
  const skipNextFetchRef = useRef(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const formatPhotonFeature = (feature) => {
    const p = feature.properties || {};
    const [lon, lat] = feature.geometry?.coordinates || [];
    const title = p.name || p.street || p.district || p.city || 'Địa điểm';
    const addressParts = [
      p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street,
      p.district,
      p.city || p.county,
      p.state,
    ].filter(Boolean);
    const label = [title, ...addressParts.filter(part => part !== title)].join(', ');
    return {
      id: `${p.osm_type || 'x'}-${p.osm_id || `${lat}-${lon}`}-${lat}-${lon}`,
      lat: Number(lat),
      lng: Number(lon),
      title,
      label: label || title,
    };
  };

  const search = async (rawQuery = query) => {
    const q = rawQuery.trim();
    if (!q) {
      setSuggestions([]);
      setShowSuggestions(false);
      setStatus('');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const id = ++requestRef.current;
    setBusy(true);
    setStatus('');
    try {
      const bias = area ? `&lat=${area.lat}&lon=${area.lng}` : `&lat=${initialCenter.lat}&lon=${initialCenter.lng}`;
      let normalized = [];

      // Photon (Komoot) gives much better Vietnamese prefix/autocomplete results for free (OSM data, no API key).
      try {
        const photonRes = await fetch(
          `https://photon.komoot.io/api/?limit=8${bias}&q=${encodeURIComponent(q)}`,
          { signal: controller.signal }
        );
        if (photonRes.ok) {
          const photonData = await photonRes.json();
          const vnFeatures = (photonData.features || []).filter(
            (f) => !f.properties?.countrycode || f.properties.countrycode.toUpperCase() === 'VN'
          );
          const list = vnFeatures.length ? vnFeatures : (photonData.features || []);
          normalized = list.slice(0, 6).map(formatPhotonFeature).filter(item => Number.isFinite(item.lat) && Number.isFinite(item.lng));
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }

      // Fallback to Nominatim if Photon returns no results or fails.
      if (!normalized.length) {
        const nomRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&accept-language=vi&countrycodes=vn&limit=6&q=${encodeURIComponent(q)}`,
          { signal: controller.signal }
        );
        if (!nomRes.ok) throw new Error();
        const nomData = await nomRes.json();
        normalized = nomData.map((item) => ({
          id: `${item.place_id}-${item.lat}-${item.lon}`,
          lat: Number(item.lat),
          lng: Number(item.lon),
          title: item.name || item.display_name.split(',')[0],
          label: item.display_name,
        }));
      }

      if (id !== requestRef.current) return;
      if (!normalized.length) {
        setSuggestions([]);
        setShowSuggestions(false);
        return setStatus('Không tìm thấy địa điểm. Bạn có thể nhấn trực tiếp trên bản đồ.');
      }
      setSuggestions(normalized);
      setShowSuggestions(true);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (id === requestRef.current) setStatus('Không thể tìm địa chỉ lúc này. Hãy chọn trực tiếp trên bản đồ.');
    } finally {
      if (id === requestRef.current) setBusy(false);
    }
  };

  useEffect(() => {
    if (apiKey) return;
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
      abortRef.current?.abort();
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const timer = setTimeout(() => { search(q); }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, apiKey]);

  const selectSuggestion = (item) => {
    skipNextFetchRef.current = true;
    setQuery(item.title);
    setSuggestions([]);
    setShowSuggestions(false);
    setStatus('');
    onChange({ lat: item.lat, lng: item.lng, label: item.label });
  };

  return <div>
    {apiKey ? <GooglePlaceSearch apiKey={apiKey} area={area} radius={radius} onChange={onChange} /> : (
      <div className="rm-map-search-wrap" ref={wrapperRef}>
        <div className="rm-map-search">
          <input
            aria-label="Địa chỉ muốn tìm phòng"
            placeholder="Tìm địa chỉ hoặc chọn trên bản đồ"
            value={query}
            onFocus={() => { if (suggestions.length) setShowSuggestions(true); }}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
          />
          <button type="button" aria-label="Tìm địa chỉ" disabled={busy} onClick={() => search()}>
            <Search size={19} />
          </button>
        </div>
        {showSuggestions && suggestions.length > 0 && (
          <ul className="rm-map-suggestions" role="listbox" aria-label="Gợi ý địa điểm">
            {suggestions.map((item) => (
              <li key={item.id} role="option" aria-selected="false">
                <button type="button" onClick={() => selectSuggestion(item)}>
                  <MapPin size={15} />
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.label}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )}
    {status && <p className="rm-map-status" role="status">{status}</p>}
    <div className="rm-map">{apiKey ? <GoogleArea area={area} radius={radius} onChange={onChange} apiKey={apiKey} onStatus={setStatus} /> :
      <MapContainer center={area || initialCenter} zoom={13} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <MapEvents area={area} radius={radius} onChange={onChange} />
        {area && <><Circle center={area} radius={radius} pathOptions={{ color: '#2563eb', weight: 2, fillOpacity: 0.14 }} /><Marker position={area} icon={pin} /></>}
      </MapContainer>}
    </div>
    <div className="rm-map-caption"><MapPin size={16} /><span>{area?.label || 'Nhấn vào bản đồ để chọn tâm khu vực muốn ở.'}</span></div>
    {!apiKey && <p className="rm-map-status" style={{ marginTop: 8, marginBottom: 0 }}>Bản đồ OpenStreetMap</p>}
  </div>;
}
