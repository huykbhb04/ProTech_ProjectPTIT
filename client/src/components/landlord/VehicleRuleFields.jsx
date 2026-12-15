import { Bike, Check } from 'lucide-react';

// Quy định để xe của phòng: số phương tiện tối đa và có cho để xe điện hay không.
// Dùng chung cho form thêm/sửa phòng và form tin đăng. `value` là { max_vehicles, allow_electric_vehicle }.
// allow_electric_vehicle: 1 = cho phép, 0 = không, '' / null = chưa quy định (hiển thị như cho phép).
const VehicleRuleFields = ({ value, onChange, disabled = false, compact = false }) => {
    const allowElectric = value?.allow_electric_vehicle === '' || value?.allow_electric_vehicle == null
        ? true : Boolean(Number(value.allow_electric_vehicle));
    const label = 'block text-[11px] font-semibold text-[#737686] uppercase tracking-wider mb-1.5';

    return (
        <div className={compact ? 'space-y-3' : 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
            <div>
                <label className={label}>Số phương tiện tối đa</label>
                <div className="relative">
                    <Bike size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#737686]" />
                    <input
                        type="number" min="0" max="20" placeholder="VD: 2"
                        disabled={disabled}
                        className="w-full rounded-lg border bg-white py-2.5 pl-8 pr-3 text-xs font-semibold text-[#191b23] transition-all focus:outline-none focus:ring-2 disabled:bg-[#f1f4fb]"
                        style={{ borderColor: '#c3c6d7' }}
                        value={value?.max_vehicles ?? ''}
                        onChange={(e) => onChange({ ...value, max_vehicles: e.target.value })}
                    />
                </div>
                <p className="mt-1 text-[11px] text-[#737686]">Gồm xe đạp. Để trống nếu không giới hạn.</p>
            </div>
            <div>
                <label className={label}>Xe điện</label>
                <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={allowElectric}
                    onClick={() => onChange({ ...value, allow_electric_vehicle: allowElectric ? 0 : 1 })}
                    className="flex w-full items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors disabled:cursor-default"
                    style={allowElectric
                        ? { backgroundColor: '#eff6ff', borderColor: '#2563eb', color: '#1d4ed8' }
                        : { backgroundColor: '#ffffff', borderColor: '#c3c6d7', color: '#434655' }}
                >
                    <span className="flex h-4 w-4 items-center justify-center rounded border" style={allowElectric ? { backgroundColor: '#2563eb', borderColor: '#2563eb' } : { borderColor: '#c3c6d7' }}>
                        {allowElectric && <Check size={12} className="text-white" />}
                    </span>
                    Cho phép để xe máy điện
                </button>
            </div>
        </div>
    );
};

export default VehicleRuleFields;
