import { useEffect, useRef, useState } from 'react';
import LocationPicker from '../LocationPicker';
import { geocodeAddress } from '../../utils/geocodeAddress';

const ZOOM = { house: 18, street: 17, ward: 15, district: 13, province: 10 };
const NOTES = {
    house: 'Đã ghim đúng số nhà.',
    street: 'Đã ghim theo tên đường.',
    ward: 'Đã ghim gần đúng theo phường/xã.',
    district: 'Đã ghim gần đúng theo quận/huyện.',
    province: 'Đã ghim gần đúng theo tỉnh/thành.',
};

// The map that follows the address as it is filled in. A click on the map wins over it.
// With `keepPin` (editing) the saved pin stays until the landlord asks to move it.
const AddressMapPicker = ({ street, ward, district, province, position, onChange, keepPin = false }) => {
    // 'address' follows what is typed; 'saved' and 'hand' leave the pin alone.
    const [mode, setMode] = useState(keepPin ? 'saved' : 'address');
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(null);
    const onChangeRef = useRef(onChange);
    const fromSearch = useRef(false);
    const following = mode === 'address';
    const wanted = JSON.stringify([street.trim(), ward, district, province, attempt]);
    const searching = following && Boolean(province) && result?.wanted !== wanted;

    useEffect(() => { onChangeRef.current = onChange; });

    useEffect(() => {
        if (!following || !province) return undefined;
        const controller = new AbortController();
        // Wait for a pause in the typing.
        const timer = setTimeout(async () => {
            const found = await geocodeAddress({ street: street.trim(), ward, district, province }, { signal: controller.signal })
                .catch(() => null);
            if (controller.signal.aborted) return;
            if (found) {
                fromSearch.current = true;
                onChangeRef.current({ lat: found.lat, lng: found.lng });
            } else if (fromSearch.current) {
                // A pin found for the previous address must not be saved as this one's.
                // A saved or hand-picked pin is the landlord's own and stays.
                fromSearch.current = false;
                onChangeRef.current(null);
            }
            setResult({ wanted: JSON.stringify([street.trim(), ward, district, province, attempt]), level: found?.level });
        }, 900);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [street, ward, district, province, attempt, following]);

    const pickByHand = ({ lat, lng }) => {
        fromSearch.current = false;
        setMode('hand');
        onChange({ lat, lng });
    };

    const followAddress = () => {
        setResult(null);
        setMode('address');
    };

    const action = 'ml-2 font-semibold text-[#004ac6] underline';
    const level = following && !searching ? result?.level : undefined;
    const failed = following && !searching && Boolean(province) && result && !result.level;

    return (
        <>
            <LocationPicker position={position} onLocationChange={pickByHand} zoom={level && ZOOM[level]} />
            <p role="status" className="mt-1 text-[11.5px] text-[#434655]">
                {following && !province && (keepPin
                    ? 'Địa chỉ cần có tỉnh/thành mới tự ghim được. Hãy bấm vào bản đồ để chọn.'
                    : 'Chọn địa chỉ ở trên, bản đồ sẽ tự ghim vị trí.')}
                {searching && 'Đang tìm vị trí theo địa chỉ…'}
                {level && (
                    <>
                        {NOTES[level]}
                        {level !== 'house' && (street.trim() ? ' Bấm vào bản đồ để chỉnh đúng nhà.' : ' Nhập số nhà, tên đường để ghim sát hơn.')}
                    </>
                )}
                {failed && (
                    <>
                        Chưa tìm được vị trí theo địa chỉ này.
                        {position ? ' Vị trí đang ghim được giữ nguyên.' : ' Hãy bấm vào bản đồ để chọn.'}
                        <button type="button" onClick={() => setAttempt(value => value + 1)} className={action}>Thử lại</button>
                    </>
                )}
                {!following && (
                    <>
                        {mode === 'hand' && 'Bạn đã tự chọn vị trí trên bản đồ.'}
                        {mode === 'saved' && (position
                            ? 'Đang giữ vị trí đã lưu. Bấm vào bản đồ để đổi.'
                            : 'Tòa này chưa ghim vị trí. Bấm vào bản đồ để chọn.')}
                        {province && <button type="button" onClick={followAddress} className={action}>Ghim lại theo địa chỉ</button>}
                    </>
                )}
            </p>
            {position && (
                <p className="mt-1 text-[11.5px] font-semibold text-[#004ac6]">
                    ✓ Đã chọn: {Number(position.lat).toFixed(6)}, {Number(position.lng).toFixed(6)}
                </p>
            )}
        </>
    );
};

export default AddressMapPicker;
