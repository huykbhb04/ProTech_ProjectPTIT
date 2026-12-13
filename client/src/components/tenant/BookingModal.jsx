import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { X, Calendar, Clock, CircleCheck, MapPin, Info, UserRound, Phone, Building2, TriangleAlert } from 'lucide-react';
import bookingService from '../../services/bookingService';
import userService from '../../services/userService';
import { getRoleBasePath } from '../../utils/rolePaths';

const formatPrice = (value) => Number(value || 0).toLocaleString('vi-VN');

const BookingModal = ({ isOpen, onClose, roomId, roomNumber, buildingName, title, image, address, rentPrice, onSuccess }) => {
    const authUser = useSelector((state) => state.auth.user);
    // The login response has no phone number, so contact info comes from the profile API.
    const [profile, setProfile] = useState(null);
    const [profileLoading, setProfileLoading] = useState(true);
    const [bookingDate, setBookingDate] = useState('');
    const [bookingTime, setBookingTime] = useState('');
    const [note, setNote] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        if (!isOpen) return undefined;
        setBookingDate(new Date().toISOString().split('T')[0]);
        setError('');
        setProfileLoading(true);
        let ignore = false;
        userService.getProfile()
            .then((data) => { if (!ignore) setProfile(data); })
            .catch(() => {
                if (ignore) return;
                setProfile(null);
                setError('Không tải được thông tin liên hệ. Vui lòng đóng và mở lại.');
            })
            .finally(() => { if (!ignore) setProfileLoading(false); });
        return () => { ignore = true; };
    }, [isOpen]);

    if (!isOpen) return null;

    const displayTitle = title || `Phòng ${roomNumber}${buildingName ? ` - ${buildingName}` : ''}`;
    const displayAddress = address || buildingName;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        const selectedAt = new Date(`${bookingDate}T${bookingTime}:00`);
        const minAllowedAt = new Date(Date.now() + 60 * 60 * 1000);
        if (Number.isNaN(selectedAt.getTime())) {
            setError('Vui lòng chọn ngày và giờ hợp lệ.');
            return;
        }
        if (selectedAt < minAllowedAt) {
            setError('Vui lòng chọn lịch hẹn cách thời điểm hiện tại ít nhất 1 tiếng.');
            return;
        }
        if (!profile?.full_name || !profile?.phone_number) {
            setError('Vui lòng cập nhật đầy đủ họ tên và số điện thoại trong hồ sơ cá nhân trước khi đặt lịch.');
            return;
        }

        setLoading(true);
        try {
            await bookingService.createBooking({
                roomId,
                bookingDate,
                bookingTime,
                leadPersonName: profile.full_name,
                leadPersonPhone: profile.phone_number,
                note: note.trim() || undefined
            });
            setSuccess(true);
            if (onSuccess) onSuccess();
            setTimeout(() => {
                onClose();
                setSuccess(false);
                setBookingTime('');
                setNote('');
            }, 3500);
        } catch (err) {
            setError(err.response?.data?.message || 'Có lỗi xảy ra khi đặt lịch.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#191b23]/45 backdrop-blur-sm">
            <div
                role="dialog"
                aria-modal="true"
                className="flex max-h-[92vh] w-full max-w-[540px] flex-col overflow-hidden rounded-lg border bg-white shadow-xl"
                style={{ borderColor: 'rgba(195,198,215,0.8)' }}
            >
                {/* Header */}
                <div className="flex items-start justify-between border-b px-6 pb-4 pt-5" style={{ borderColor: 'rgba(195,198,215,0.4)' }}>
                    <div>
                        <h2 className="text-[24px] font-semibold" style={{ color: '#191b23' }}>Đặt lịch xem phòng</h2>
                        <p className="mt-0.5 text-[14px]" style={{ color: '#434655' }}>Chọn thời gian phù hợp để chủ nhà xác nhận lịch hẹn</p>
                    </div>
                    <button onClick={onClose} className="rounded-lg p-1.5 transition-colors hover:bg-[#f3f3fe]" style={{ color: '#434655' }} aria-label="Đóng" type="button">
                        <X size={20} />
                    </button>
                </div>

                {/* Scrollable body */}
                <div className="space-y-5 overflow-y-auto px-6 py-5">
                    {/* Room summary */}
                    <div className="flex items-center gap-3.5 rounded-lg border p-3.5" style={{ borderColor: 'rgba(195,198,215,0.5)', backgroundColor: '#f3f3fe' }}>
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border" style={{ borderColor: 'rgba(195,198,215,0.4)' }}>
                            {image ? (
                                <img src={image} alt="" className="h-full w-full object-cover" />
                            ) : (
                                <div className="flex h-full w-full items-center justify-center bg-white">
                                    <Building2 size={22} style={{ color: '#737686' }} />
                                </div>
                            )}
                        </div>
                        <div className="min-w-0 flex-1">
                            <h3 className="truncate text-[14px] font-semibold" style={{ color: '#191b23' }}>{displayTitle}</h3>
                            {displayAddress && (
                                <p className="mt-0.5 flex items-center gap-1 text-[14px]" style={{ color: '#434655' }}>
                                    <MapPin size={14} style={{ color: '#737686' }} />
                                    <span className="truncate">{displayAddress}</span>
                                </p>
                            )}
                            {rentPrice != null && (
                                <p className="mt-1 text-[14px] font-bold" style={{ color: '#2563eb' }}>{formatPrice(rentPrice)}đ/tháng</p>
                            )}
                        </div>
                    </div>

                    {success ? (
                        <div className="flex items-start gap-3 rounded-lg border p-4" style={{ borderColor: 'rgba(37,99,235,0.3)', backgroundColor: 'rgba(37,99,235,0.1)' }}>
                            <CircleCheck size={20} className="shrink-0" style={{ color: '#2563eb' }} />
                            <div>
                                <p className="text-[14px] font-semibold" style={{ color: '#191b23' }}>Đã gửi yêu cầu đặt lịch!</p>
                                <p className="mt-0.5 text-[14px]" style={{ color: '#434655' }}>Chủ nhà sẽ sớm xác nhận lịch hẹn xem phòng của bạn.</p>
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                                <div>
                                    <label className="mb-2.5 block text-[14px] font-semibold" style={{ color: '#191b23' }}>Chọn ngày xem phòng</label>
                                    <div className="relative">
                                        <Calendar size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: '#737686' }} />
                                        <input
                                            type="date"
                                            required
                                            min={new Date().toISOString().split('T')[0]}
                                            value={bookingDate}
                                            onChange={(e) => setBookingDate(e.target.value)}
                                            className="w-full rounded-lg border bg-white py-2 pl-9 pr-3.5 text-[14px] outline-none transition-all focus:ring-2"
                                            style={{ borderColor: '#c3c6d7', color: '#191b23' }}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="mb-2.5 block text-[14px] font-semibold" style={{ color: '#191b23' }}>Chọn giờ xem phòng</label>
                                    <div className="relative">
                                        <Clock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: '#737686' }} />
                                        <input
                                            type="time"
                                            required
                                            value={bookingTime}
                                            onChange={(e) => setBookingTime(e.target.value)}
                                            className="w-full rounded-lg border bg-white py-2 pl-9 pr-3.5 text-[14px] outline-none transition-all focus:ring-2"
                                            style={{ borderColor: '#c3c6d7', color: '#191b23' }}
                                        />
                                    </div>
                                </div>
                            </div>

                            <div>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[14px] font-semibold" style={{ color: '#191b23' }}>Thông tin liên hệ</span>
                                    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ backgroundColor: 'rgba(37,99,235,0.1)', color: '#2563eb' }}>
                                        <UserRound size={14} /> Lấy từ tài khoản của bạn
                                    </span>
                                </div>
                                {profileLoading ? (
                                    <p className="mt-2.5 text-[14px]" style={{ color: '#737686' }}>Đang tải thông tin liên hệ...</p>
                                ) : profile?.full_name && profile?.phone_number ? (
                                    <div className="mt-2.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                                        <div className="flex items-center gap-2 rounded-lg border px-3.5 py-2" style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe' }}>
                                            <UserRound size={16} style={{ color: '#737686' }} />
                                            <span className="truncate text-[14px]" style={{ color: '#191b23' }}>{profile.full_name}</span>
                                        </div>
                                        <div className="flex items-center gap-2 rounded-lg border px-3.5 py-2" style={{ borderColor: '#c3c6d7', backgroundColor: '#f3f3fe' }}>
                                            <Phone size={16} style={{ color: '#737686' }} />
                                            <span className="truncate text-[14px]" style={{ color: '#191b23' }}>{profile.phone_number}</span>
                                        </div>
                                    </div>
                                ) : profile && (
                                    <div className="mt-2.5 flex items-start gap-2 rounded-lg border p-3" style={{ borderColor: '#ffdad6', backgroundColor: '#ffdad6' }}>
                                        <TriangleAlert size={16} className="mt-0.5 shrink-0" style={{ color: '#ba1a1a' }} />
                                        <p className="text-[14px]" style={{ color: '#ba1a1a' }}>
                                            Hồ sơ của bạn còn thiếu họ tên hoặc số điện thoại. Vui lòng{' '}
                                            <Link to={`${getRoleBasePath(authUser?.role)}/profile`} className="font-semibold underline">cập nhật hồ sơ</Link> trước khi đặt lịch.
                                        </p>
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className="mb-1.5 block text-[14px] font-semibold" style={{ color: '#191b23' }}>
                                    Ghi chú cho chủ nhà <span className="text-[14px] font-normal" style={{ color: '#434655' }}>(tùy chọn)</span>
                                </label>
                                <textarea
                                    rows={2}
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    placeholder="Ví dụ: Mình muốn xem thêm khu vực để xe và ban công..."
                                    className="w-full resize-none rounded-lg border bg-white px-3.5 py-2 text-[14px] outline-none transition-all focus:ring-2"
                                    style={{ borderColor: '#c3c6d7', color: '#191b23' }}
                                />
                            </div>

                            {error && (
                                <div className="rounded-lg border p-3 text-[14px] font-medium" style={{ borderColor: '#ffdad6', backgroundColor: '#ffdad6', color: '#ba1a1a' }}>
                                    {error}
                                </div>
                            )}
                        </form>
                    )}
                </div>

                {/* Footer */}
                <div className="flex flex-col gap-3 border-t px-6 py-4 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: 'rgba(195,198,215,0.4)', backgroundColor: 'rgba(243,243,254,0.5)' }}>
                    <p className="flex items-center gap-1.5 text-[14px]" style={{ color: '#434655' }}>
                        <Info size={16} className="shrink-0" style={{ color: '#2563eb' }} />
                        <span>Chủ nhà sẽ phản hồi xác nhận qua thông báo &amp; tin nhắn.</span>
                    </p>
                    <div className="flex shrink-0 items-center justify-end gap-2.5">
                        <button onClick={onClose} type="button" className="rounded-lg border bg-white px-4 py-2 text-[14px] font-medium transition-colors hover:bg-[#f3f3fe]" style={{ borderColor: '#c3c6d7', color: '#434655' }}>
                            Hủy
                        </button>
                        {!success && (
                            <button
                                onClick={handleSubmit}
                                disabled={loading || profileLoading || !profile?.full_name || !profile?.phone_number}
                                type="submit"
                                className="flex items-center gap-1.5 rounded-lg px-4 py-2 text-[14px] font-medium text-white transition-colors hover:bg-[#004ac6] disabled:opacity-50"
                                style={{ backgroundColor: '#2563eb' }}
                            >
                                <Calendar size={18} />
                                {loading ? 'Đang gửi yêu cầu...' : 'Xác nhận đặt lịch'}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default BookingModal;
