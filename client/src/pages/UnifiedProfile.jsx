import React, { useState, useEffect } from 'react';
import {
    User, Camera, Mail, ShieldCheck, Lock,
    CreditCard, Star, Save, Landmark,
    CircleAlert, Loader, IdCard
} from 'lucide-react';
import { useDispatch } from 'react-redux';
import userService from '../services/userService';
import { toast } from 'react-hot-toast';
import { updateUser } from '../features/auth/authSlice';
import Modal from '../components/ui/Modal';
import ChangePasswordModal from '../components/ChangePasswordModal';
import { BANKS } from '../utils/banks';

const UnifiedProfile = () => {
    const dispatch = useDispatch();
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(false);
    const [verifying, setVerifying] = useState(false);

    // Email change (OTP-gated) state
    const [showPasswordModal, setShowPasswordModal] = useState(false);
    const [showEmailModal, setShowEmailModal] = useState(false);
    const [emailStep, setEmailStep] = useState('input');
    const [newEmailInput, setNewEmailInput] = useState('');
    const [emailOtpInput, setEmailOtpInput] = useState('');
    const [emailChanging, setEmailChanging] = useState(false);

    // Form state
    const [formData, setFormData] = useState({
        full_name: '',
        email: '',
        phone_number: '',
        date_of_birth: '',
        address: ''
    });

    // Tài khoản nhận thanh toán (chỉ chủ trọ)
    const [account, setAccount] = useState(null);
    const [showAccountModal, setShowAccountModal] = useState(false);
    const [accountForm, setAccountForm] = useState({ bank_name: '', account_number: '', account_name: '' });
    const [accountSaving, setAccountSaving] = useState(false);

    useEffect(() => {
        fetchProfile();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const fetchProfile = async () => {
        try {
            setLoading(true);
            setError(false);
            const data = await userService.getProfile();
            setProfile(data);
            if (data.role === 'landlord') fetchAccount();
            const formatDateForInput = (dateValue) => {
                if (!dateValue) return '';
                // Nếu server trả về "YYYY-MM-DD" (do đã đặt dateStrings: true)
                if (typeof dateValue === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateValue)) {
                    return dateValue.split(' ')[0].split('T')[0];
                }
                const d = new Date(dateValue);
                const year = d.getFullYear();
                const month = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                return `${year}-${month}-${day}`;
            };

            setFormData({
                full_name: data.full_name || '',
                email: data.email || '',
                phone_number: data.phone_number || '',
                date_of_birth: data.date_of_birth ? formatDateForInput(data.date_of_birth) : '',
                address: data.address || ''
            });
        } catch (err) {
            console.error('Lỗi khi tải profile:', err);
            setError(true);
            toast.error('Lỗi khi tải thông tin cá nhân');
        } finally {
            setLoading(false);
        }
    };

    const fetchAccount = async () => {
        try {
            setAccount(await userService.getReceivingAccount());
        } catch {
            toast.error('Không tải được tài khoản nhận thanh toán');
        }
    };

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleAvatarChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const uploadData = new FormData();
        uploadData.append('avatar', file);

        try {
            setSaving(true);
            const res = await userService.uploadAvatar(uploadData);
            setProfile(prev => ({ ...prev, avatar_url: res.avatarUrl }));
            // Đồng bộ với Redux Navbar
            dispatch(updateUser({ avatar_url: res.avatarUrl, avatar: res.avatarUrl }));
            toast.success('Cập nhật ảnh đại diện thành công');
        } catch {
            toast.error('Lỗi khi tải ảnh lên');
        } finally {
            setSaving(false);
        }
    };

    const handleSubmitProfile = async (e) => {
        e.preventDefault();
        try {
            setSaving(true);
            await userService.updateProfile(formData);
            toast.success('Đã lưu thông tin cá nhân');
            // Đồng bộ với Redux Navbar
            dispatch(updateUser({
                full_name: formData.full_name,
                fullName: formData.full_name,
                email: formData.email,
                phone_number: formData.phone_number
            }));
            fetchProfile();
        } catch {
            toast.error('Lỗi khi cập nhật thông tin');
        } finally {
            setSaving(false);
        }
    };

    const handleVerifyIdentity = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            setVerifying(true);
            const result = await userService.verifyIdentity(file);
            toast.success(result.message || 'Đã gửi ảnh CCCD, vui lòng chờ admin duyệt.');
            fetchProfile();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Lỗi khi xác thực danh tính');
        } finally {
            setVerifying(false);
            e.target.value = '';
        }
    };

    const resetEmailModal = () => {
        setShowEmailModal(false);
        setEmailStep('input');
        setNewEmailInput('');
        setEmailOtpInput('');
    };

    const handleRequestEmailChange = async () => {
        if (!newEmailInput.trim()) return;
        try {
            setEmailChanging(true);
            await userService.requestEmailChange(newEmailInput.trim());
            toast.success('Đã gửi mã xác thực tới email mới');
            setEmailStep('otp');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Lỗi khi gửi mã xác thực');
        } finally {
            setEmailChanging(false);
        }
    };

    const handleConfirmEmailChange = async () => {
        if (!emailOtpInput.trim()) return;
        try {
            setEmailChanging(true);
            await userService.confirmEmailChange(emailOtpInput.trim());
            toast.success('Đã đổi email thành công');
            resetEmailModal();
            fetchProfile();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Mã xác thực không đúng');
        } finally {
            setEmailChanging(false);
        }
    };

    const openAccountModal = () => {
        setAccountForm({
            bank_name: account?.is_default ? '' : account?.bank_name || '',
            account_number: account?.is_default ? '' : account?.account_number || '',
            account_name: account?.is_default ? '' : account?.account_name || '',
        });
        setShowAccountModal(true);
    };

    const handleSaveAccount = async (e) => {
        e.preventDefault();
        setAccountSaving(true);
        try {
            const res = await userService.saveReceivingAccount(accountForm);
            setAccount(res.account);
            setShowAccountModal(false);
            toast.success(res.message);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không lưu được tài khoản nhận thanh toán');
        } finally {
            setAccountSaving(false);
        }
    };

    const handleResetAccount = async () => {
        if (!window.confirm('Dùng lại tài khoản mặc định của hệ thống?')) return;
        try {
            const res = await userService.resetReceivingAccount();
            setAccount(res.account);
            toast.success(res.message);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không đặt lại được tài khoản');
        }
    };

    const FONT = { fontFamily: "'Be Vietnam Pro', sans-serif" };
    const FIELD = 'w-full rounded-lg border border-[#c3c6d7] bg-white px-3.5 py-2.5 text-sm text-[#191b23] placeholder:text-[#9aa0b4] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 disabled:cursor-not-allowed disabled:bg-[#f3f3fe] disabled:text-[#737686]';
    const LABEL = 'mb-1 block text-xs font-semibold text-[#434655]';
    const ROLE_LABEL = { tenant: 'Người thuê', landlord: 'Chủ nhà', admin: 'Quản trị viên' };
    const isLandlord = profile?.role === 'landlord';

    if (loading) return (
        <div className="flex min-h-[60vh] items-center justify-center bg-[#faf8ff]">
            <Loader className="animate-spin text-[#2563eb]" size={36} />
        </div>
    );

    if (error || !profile) return (
        <div className="flex min-h-[60vh] items-center justify-center bg-[#faf8ff] p-8" style={FONT}>
            <div className="max-w-sm space-y-5 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
                    <CircleAlert size={32} className="text-[#ba1a1a]" />
                </div>
                <div>
                    <h2 className="mb-1 text-xl font-bold text-[#191b23]">Không thể tải thông tin</h2>
                    <p className="text-sm text-[#434655]">Đã xảy ra lỗi khi tải thông tin cá nhân. Vui lòng thử lại.</p>
                </div>
                <button onClick={fetchProfile} className="rounded-lg bg-[#2563eb] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6]">Thử lại</button>
            </div>
        </div>
    );

    const verifyBadge = profile.is_verified ? (
        <span className="flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700"><ShieldCheck size={14} /> Đã xác thực</span>
    ) : profile.verification_status === 'pending' ? (
        <span className="flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700"><IdCard size={14} /> Đang chờ admin duyệt</span>
    ) : (
        <label className={`flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-200 ${verifying ? 'pointer-events-none opacity-60' : ''}`}>
            {verifying ? <Loader className="animate-spin" size={14} /> : <IdCard size={14} />}
            {verifying ? 'Đang gửi...' : profile.verification_status === 'rejected' ? 'Bị từ chối — tải lại ảnh CCCD' : 'Chưa xác thực — tải ảnh CCCD'}
            <input type="file" className="hidden" accept="image/*" onChange={handleVerifyIdentity} disabled={verifying} />
        </label>
    );

    return (
        <div className="min-h-screen bg-[#faf8ff]" style={FONT}>
            <header className="flex h-16 items-center border-b border-[#c3c6d7] bg-[#faf8ff] px-6 md:px-8">
                <h2 className="text-2xl font-bold text-[#191b23]">Hồ sơ cá nhân</h2>
            </header>

            <div className="mx-auto max-w-[1280px] space-y-6 p-6 md:p-8">
                {/* Hero */}
                <section className="flex flex-col gap-6 rounded-2xl border border-[#c3c6d7] bg-white p-6 md:flex-row md:items-center md:p-8">
                    <div className="group relative h-24 w-24 shrink-0 overflow-hidden rounded-full border border-[#c3c6d7]">
                        <img
                            src={profile.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.full_name || 'U')}&background=2563eb&color=fff`}
                            alt="Ảnh đại diện" className="h-full w-full object-cover"
                        />
                        <label className="absolute inset-0 flex cursor-pointer items-center justify-center bg-[#0c1a3a]/50 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100" title="Đổi ảnh đại diện">
                            <Camera className="text-white" size={22} />
                            <input type="file" className="sr-only" accept="image/*" aria-label="Đổi ảnh đại diện" onChange={handleAvatarChange} disabled={saving} />
                        </label>
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                        <h1 className="truncate text-2xl font-bold text-[#191b23]">{profile.full_name}</h1>
                        <p className="flex items-center gap-2 text-sm text-[#434655]"><Mail size={15} className="text-[#737686]" /> {profile.email}</p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="rounded-full bg-[#eff4ff] px-3 py-1 text-xs font-semibold text-[#2563eb]">{ROLE_LABEL[profile.role] || 'Khách'}</span>
                            {verifyBadge}
                        </div>
                    </div>

                    <div className="flex flex-col gap-3 md:items-end">
                        {profile.role === 'tenant' && (
                            <div className="flex items-center gap-3 rounded-xl border border-[#e2e8f0] bg-[#faf8ff] px-4 py-3">
                                <Star className="fill-yellow-500 text-yellow-500" size={20} />
                                <div>
                                    <p className="text-xs font-semibold text-[#434655]">Điểm uy tín</p>
                                    <p className="text-xl font-bold leading-none text-[#191b23]">{profile.reputation_score ?? 100}</p>
                                </div>
                            </div>
                        )}
                        <button type="button" onClick={() => setShowPasswordModal(true)}
                            className="flex items-center justify-center gap-2 rounded-lg border border-[#2563eb] px-5 py-2.5 text-sm font-semibold text-[#2563eb] transition-colors hover:bg-[#eff4ff]">
                            <Lock size={16} /> Đổi mật khẩu
                        </button>
                    </div>
                </section>

                <div className={`grid grid-cols-1 gap-6 ${isLandlord ? 'lg:grid-cols-3' : ''}`}>
                    {/* Thông tin cá nhân */}
                    <section className={`rounded-2xl border border-[#c3c6d7] bg-white p-6 md:p-8 ${isLandlord ? 'lg:col-span-2' : 'max-w-3xl'}`}>
                        <h3 className="mb-6 flex items-center gap-2 text-lg font-bold text-[#191b23]"><User size={20} className="text-[#2563eb]" /> Thông tin cá nhân</h3>
                        <form onSubmit={handleSubmitProfile} className="grid grid-cols-1 gap-5 md:grid-cols-2">
                            <div>
                                <label htmlFor="full_name" className={LABEL}>Họ và tên</label>
                                <input id="full_name" name="full_name" value={formData.full_name} onChange={handleInputChange} className={FIELD} />
                            </div>
                            <div>
                                <div className="mb-1 flex items-center justify-between">
                                    <label htmlFor="email" className="text-xs font-semibold text-[#434655]">Email</label>
                                    <button type="button" onClick={() => setShowEmailModal(true)} className="text-xs font-semibold text-[#2563eb] hover:underline">Đổi email</button>
                                </div>
                                <input id="email" name="email" type="email" value={formData.email} readOnly disabled className={FIELD} />
                            </div>
                            <div>
                                <label htmlFor="phone_number" className={LABEL}>Số điện thoại</label>
                                <input id="phone_number" name="phone_number" value={formData.phone_number} onChange={handleInputChange} className={FIELD} inputMode="tel" />
                            </div>
                            <div>
                                <label htmlFor="date_of_birth" className={LABEL}>Ngày sinh</label>
                                <input id="date_of_birth" name="date_of_birth" type="date" value={formData.date_of_birth} onChange={handleInputChange} className={FIELD} />
                            </div>
                            <div className="md:col-span-2">
                                <label htmlFor="address" className={LABEL}>Địa chỉ thường trú</label>
                                <input id="address" name="address" value={formData.address} onChange={handleInputChange} className={FIELD} placeholder="Nhập địa chỉ hiện tại của bạn" />
                            </div>
                            <div className="pt-2 md:col-span-2">
                                <button type="submit" disabled={saving}
                                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#004ac6] disabled:opacity-60 md:w-auto">
                                    {saving ? <Loader className="animate-spin" size={16} /> : <Save size={16} />} Lưu thay đổi
                                </button>
                            </div>
                        </form>
                    </section>

                    {/* Tài khoản nhận thanh toán (chủ trọ) */}
                    {isLandlord && (
                        <section className="flex flex-col rounded-2xl border border-[#c3c6d7] bg-white p-6 md:p-8">
                            <h3 className="mb-5 flex items-center gap-2 text-lg font-bold text-[#191b23]"><Landmark size={20} className="text-[#2563eb]" /> Nhận thanh toán</h3>
                            {account ? (
                                <>
                                    <div className="rounded-xl border border-[#dbe1ff] bg-[#f5f8ff] p-4">
                                        <div className="mb-3 flex flex-wrap items-center gap-2">
                                            <span className="rounded-full bg-[#2563eb] px-3 py-1 text-xs font-semibold text-white">Chuyển khoản ngân hàng</span>
                                            {account.is_default && <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">Mặc định</span>}
                                        </div>
                                        <p className="text-xs font-semibold text-[#737686]">{account.bank_name}</p>
                                        <p className="text-lg font-bold tracking-wide text-[#191b23]">{account.account_number}</p>
                                        <p className="text-sm text-[#434655]">{account.account_name}</p>
                                    </div>
                                    <p className="mt-3 text-xs leading-relaxed text-[#434655]">
                                        {account.is_default
                                            ? 'Đang dùng tài khoản SePay của hệ thống. Tiền người thuê thanh toán được cộng vào ví của bạn.'
                                            : 'Tài khoản của bạn đã được lưu. Hiện tiền người thuê thanh toán vẫn đi qua tài khoản SePay của hệ thống rồi cộng vào ví của bạn.'}
                                    </p>
                                    <div className="mt-4 flex flex-wrap gap-3">
                                        <button type="button" onClick={openAccountModal} className="flex items-center gap-2 rounded-lg border border-[#2563eb] px-4 py-2 text-sm font-semibold text-[#2563eb] transition-colors hover:bg-[#eff4ff]">
                                            <CreditCard size={16} /> {account.is_default ? 'Thêm ngân hàng của bạn' : 'Sửa ngân hàng'}
                                        </button>
                                        {!account.is_default && (
                                            <button type="button" onClick={handleResetAccount} className="rounded-lg px-4 py-2 text-sm font-semibold text-[#434655] hover:bg-[#f3f3fe]">Dùng lại mặc định</button>
                                        )}
                                    </div>
                                </>
                            ) : (
                                <div className="flex flex-1 items-center justify-center py-10"><Loader className="animate-spin text-[#2563eb]" size={24} /></div>
                            )}
                        </section>
                    )}
                </div>
            </div>

            {showPasswordModal && <ChangePasswordModal onClose={() => setShowPasswordModal(false)} />}

            {showAccountModal && (
                <Modal title="Tài khoản nhận thanh toán" subtitle="Chuyển khoản ngân hàng" onClose={() => setShowAccountModal(false)} busy={accountSaving}
                    footer={(
                        <>
                            <button type="button" onClick={() => setShowAccountModal(false)} disabled={accountSaving} className="rounded-lg border border-[#c3c6d7] px-5 py-2.5 text-sm font-semibold text-[#434655] hover:bg-white">Hủy</button>
                            <button type="submit" form="account-form" disabled={accountSaving}
                                className="flex items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6] disabled:opacity-60">
                                {accountSaving && <Loader className="animate-spin" size={16} />} Lưu tài khoản
                            </button>
                        </>
                    )}>
                    <form id="account-form" onSubmit={handleSaveAccount} className="space-y-4">
                        <div>
                            <label htmlFor="acc-bank" className={LABEL}>Ngân hàng</label>
                            <select id="acc-bank" required className={FIELD} value={accountForm.bank_name} onChange={e => setAccountForm({ ...accountForm, bank_name: e.target.value })}>
                                <option value="" disabled>Chọn ngân hàng</option>
                                {BANKS.map((bank) => <option key={bank} value={bank}>{bank}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="acc-number" className={LABEL}>Số tài khoản</label>
                            <input id="acc-number" required inputMode="numeric" className={FIELD} value={accountForm.account_number} onChange={e => setAccountForm({ ...accountForm, account_number: e.target.value })} />
                        </div>
                        <div>
                            <label htmlFor="acc-name" className={LABEL}>Tên chủ tài khoản</label>
                            <input id="acc-name" required className={`${FIELD} uppercase`} placeholder="NGUYEN VAN A" value={accountForm.account_name} onChange={e => setAccountForm({ ...accountForm, account_name: e.target.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toUpperCase() })} />
                            <p className="mt-1 text-xs text-[#737686]">Viết hoa, không dấu, đúng như trên thẻ ngân hàng.</p>
                        </div>
                    </form>
                </Modal>
            )}

            {showEmailModal && (
                <Modal title="Đổi email" onClose={resetEmailModal} busy={emailChanging}
                    footer={(
                        <>
                            <button type="button" onClick={resetEmailModal} disabled={emailChanging} className="rounded-lg border border-[#c3c6d7] px-5 py-2.5 text-sm font-semibold text-[#434655] hover:bg-white">Hủy</button>
                            <button type="button" disabled={emailChanging} onClick={emailStep === 'input' ? handleRequestEmailChange : handleConfirmEmailChange}
                                className="flex items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6] disabled:opacity-60">
                                {emailChanging && <Loader className="animate-spin" size={16} />} {emailStep === 'input' ? 'Gửi mã xác thực' : 'Xác nhận đổi email'}
                            </button>
                        </>
                    )}>
                    {emailStep === 'input' ? (
                        <div>
                            <label htmlFor="new-email" className={LABEL}>Email mới</label>
                            <input id="new-email" type="email" value={newEmailInput} onChange={e => setNewEmailInput(e.target.value)} placeholder="email-moi@vidu.com" className={FIELD} />
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <p className="text-sm text-[#434655]">Mã xác thực đã được gửi tới <span className="font-semibold text-[#191b23]">{newEmailInput}</span>. Nhập mã để xác nhận.</p>
                            <div>
                                <label htmlFor="email-otp" className={LABEL}>Mã xác thực</label>
                                <input id="email-otp" value={emailOtpInput} onChange={e => setEmailOtpInput(e.target.value)} placeholder="123456" maxLength={6} inputMode="numeric"
                                    className={`${FIELD} text-center text-lg tracking-[0.4em]`} />
                            </div>
                        </div>
                    )}
                </Modal>
            )}
        </div>
    );
};

export default UnifiedProfile;
