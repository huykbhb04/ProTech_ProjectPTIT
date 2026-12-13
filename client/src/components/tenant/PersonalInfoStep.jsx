import React from 'react';
import { ChevronDown, Upload } from 'lucide-react';
import { Card, CardHeader, ImageUploadBox, StepActions } from '../contract/signingUi';

const BOX = 'rounded-lg border border-[#c3c6d7]/60 bg-[#f3f3fe]/50 p-4';
const LABEL = 'mb-1.5 block text-xs font-semibold uppercase text-[#434655]';
const INPUT = 'w-full rounded-lg border border-[#c3c6d7] bg-white px-3.5 py-2.5 text-[#191b23] placeholder:text-[#737686]/60 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20';

const Required = () => <span className="text-[#ba1a1a]">*</span>;

const Field = ({ id, label, ...input }) => (
    <div className={BOX}>
        <label htmlFor={id} className={LABEL}>{label} <Required /></label>
        <input id={id} className={INPUT} {...input} />
    </div>
);

// Step 2 of online signing: who the tenant is, with optional ID card photos.
const PersonalInfoStep = ({ info, setInfo, addressDetail, setAddressDetail, addressSelects, previews, onFile, onRemoveFile, onBack, onNext }) => {
    const update = (key, value) => setInfo(current => ({ ...current, [key]: value }));

    return (
        <div className="flex flex-col gap-6">
            <Card>
                <CardHeader mark="2" title="THÔNG TIN BÊN THUÊ (BÊN B)" />

                <div className="flex flex-col gap-4">
                    <Field id="full_name" label="Họ và tên đầy đủ" placeholder="NGUYỄN VĂN A" autoComplete="name"
                        value={info.full_name} onChange={e => update('full_name', e.target.value.toUpperCase())} />
                    <Field id="id_number" label="Số CCCD / CMND" placeholder="001234567890" inputMode="numeric"
                        value={info.id_number} onChange={e => update('id_number', e.target.value)} />
                    <Field id="dob" label="Ngày sinh" type="date"
                        value={info.dob} onChange={e => update('dob', e.target.value)} />

                    <div className={`${BOX} flex flex-col gap-3`}>
                        <div>
                            <label htmlFor="street_address" className={LABEL}>Địa chỉ thường trú <Required /></label>
                            <input id="street_address" className={INPUT} placeholder="Số nhà, tên đường"
                                value={addressDetail} onChange={e => setAddressDetail(e.target.value)} />
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {addressSelects.map(select => (
                                <div key={select.label} className="relative">
                                    <select aria-label={select.label} value={select.value} disabled={select.disabled}
                                        onChange={e => select.onChange(e.target.value)}
                                        className={`${INPUT} appearance-none pr-9 text-sm disabled:opacity-60`}>
                                        <option value="">{select.label}</option>
                                        {select.options.map(option => <option key={option.code} value={option.code}>{option.name}</option>)}
                                    </select>
                                    <ChevronDown size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#434655]" />
                                </div>
                            ))}
                        </div>
                        {info.address && <p className="text-sm italic text-[#434655]">→ {info.address}</p>}
                    </div>
                </div>

                <div className="mt-6 border-t border-[#c3c6d7]/40 pt-4">
                    <div className="mb-1 flex items-center gap-2">
                        <Upload size={18} className="text-[#2563eb]" />
                        <h3 className="text-sm font-bold uppercase text-[#191b23]">Ảnh CCCD (Tùy chọn)</h3>
                    </div>
                    <p className="mb-4 text-sm italic text-[#434655]">Ảnh CCCD giúp chủ nhà xác minh danh tính nhanh hơn.</p>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <ImageUploadBox label="Mặt trước" preview={previews.front} onChange={onFile('front')} onRemove={onRemoveFile('front')} />
                        <ImageUploadBox label="Mặt sau" preview={previews.back} onChange={onFile('back')} onRemove={onRemoveFile('back')} />
                    </div>
                    {Boolean(previews.front) !== Boolean(previews.back) && (
                        <p role="alert" className="mt-3 text-sm text-[#ba1a1a]">
                            Cần đủ cả hai mặt. Chọn thêm ảnh còn lại, hoặc xóa ảnh đã chọn.
                        </p>
                    )}
                </div>
            </Card>

            <StepActions onBack={onBack} onNext={onNext} />
        </div>
    );
};

export default PersonalInfoStep;
