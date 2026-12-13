import React from 'react';
import { Calendar, CalendarDays, CircleCheck, Info, Users } from 'lucide-react';
import { toDateInput } from '../../utils/billFormat';
import { Card, CardHeader, StepActions } from '../contract/signingUi';

const OCCUPANT_OPTIONS = [1, 2, 3, 4, 5];
const HEADING = 'mb-3 flex items-center gap-2 text-xs font-semibold uppercase text-[#434655]';

// Step 3 of online signing: when the lease starts, how long it runs and how many people move in.
const ContractOptionsStep = ({
    startDate, setStartDate, durations, duration, setDuration,
    startLabel, endLabel, occupants, setOccupants, onBack, onNext,
}) => (
    <div className="flex flex-col gap-6">
        <Card>
            <CardHeader mark="3" title="TÙY CHỌN HỢP ĐỒNG" />

            <div className="flex flex-col gap-6">
                <div>
                    <label htmlFor="start_date" className={HEADING}>
                        <Calendar size={16} className="text-[#2563eb]" /> Ngày bắt đầu thuê
                    </label>
                    <input id="start_date" type="date" value={startDate} min={toDateInput(new Date())}
                        onChange={e => setStartDate(e.target.value)}
                        className="w-full rounded-lg border border-[#c3c6d7] bg-white px-4 py-3 font-semibold text-[#191b23] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20" />
                </div>

                <div>
                    <p className={HEADING}><CalendarDays size={16} className="text-[#2563eb]" /> Thời hạn thuê</p>
                    <div className="grid grid-cols-2 gap-3">
                        {durations.map(option => {
                            const selected = duration === option.months;
                            return (
                                <button key={option.months} type="button" aria-pressed={selected} onClick={() => setDuration(option.months)}
                                    className={`flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl p-4 ${
                                        selected
                                            ? 'border-2 border-[#2563eb] bg-[#dbe1ff]/30 font-bold text-[#2563eb]'
                                            : 'border border-[#c3c6d7] bg-white font-semibold text-[#191b23] hover:bg-surface-low'
                                    }`}>
                                    {option.label}
                                    {selected && (
                                        <span className="inline-flex items-center gap-1 text-xs font-semibold">
                                            <CircleCheck size={14} /> Đã chọn
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    {startDate && (
                        <div className="mt-3 flex items-center gap-2.5 rounded-lg bg-surface-low px-4 py-3 text-sm text-[#434655]">
                            <Info size={18} className="shrink-0 text-[#2563eb]" />
                            <p>Từ <span className="font-semibold text-[#2563eb]">{startLabel}</span> đến <span className="font-semibold text-[#2563eb]">{endLabel}</span></p>
                        </div>
                    )}
                </div>

                <div>
                    <p className={HEADING}><Users size={16} className="text-[#2563eb]" /> Số người ở</p>
                    <div className="flex flex-wrap gap-3">
                        {OCCUPANT_OPTIONS.map(count => (
                            <button key={count} type="button" aria-pressed={occupants === count} onClick={() => setOccupants(count)}
                                className={`h-12 w-12 rounded-xl ${
                                    occupants === count
                                        ? 'bg-[#2563eb] font-bold text-white'
                                        : 'border border-[#c3c6d7] bg-white font-semibold text-[#191b23] hover:bg-surface-low'
                                }`}>
                                {count}
                            </button>
                        ))}
                    </div>
                    <p className="mt-3 text-sm italic text-[#434655]">* Số người ở thực tế phải đúng như đã khai báo trong hợp đồng.</p>
                </div>
            </div>
        </Card>

        <StepActions onBack={onBack} onNext={onNext} />
    </div>
);

export default ContractOptionsStep;
