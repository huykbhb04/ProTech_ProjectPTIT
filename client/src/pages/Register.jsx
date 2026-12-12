import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigate, Link } from 'react-router-dom';
import { register, reset } from '../features/auth/authSlice';
import authService from '../services/authService';
import { User, Building2, Check, Mail, Phone, Lock, Loader2 } from 'lucide-react';
import { toast } from 'react-hot-toast';

const GoogleIcon = () => (
    <svg viewBox="0 0 24 24" width="18" height="18" xmlns="http://www.w3.org/2000/svg">
        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
);

const fieldIconClass = 'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400';

const inputClass = 'w-full rounded-xl border border-gray-300 py-3 pl-11 pr-4 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors';

function Register() {
    const [step, setStep] = useState(1);
    const [otp, setOtp] = useState('');
    const [agreed, setAgreed] = useState(false);
    const [confirmPassword, setConfirmPassword] = useState('');
    const [googleLoading, setGoogleLoading] = useState(false);
    const [formData, setFormData] = useState({
        fullName: '',
        email: '',
        password: '',
        phoneNumber: '',
        role: 'guest',
    });

    const { fullName, email, password, phoneNumber, role } = formData;
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const { user, isLoading, isError, isSuccess, message } = useSelector((state) => state.auth);

    useEffect(() => {
        if (isError) toast.error(message);
        if (isSuccess) {
            toast.success('Đăng ký tài khoản thành công! Vui lòng đăng nhập.');
            navigate('/login');
        } else if (user) {
            navigate('/');
        }
        dispatch(reset());
    }, [user, isError, isSuccess, message, navigate, dispatch]);

    const onChange = (e) => {
        setFormData((prevState) => ({
            ...prevState,
            [e.target.name]: e.target.value,
        }));
    };

    const handleRoleSelect = (selectedRole) => {
        setFormData((prevState) => ({ ...prevState, role: selectedRole }));
    };

    const validateForm = () => {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const phoneRegex = /^(0|84)(3|5|7|8|9)([0-9]{8})$/;

        if (!fullName.trim()) return toast.error('Vui lòng nhập họ và tên'), false;
        if (!emailRegex.test(email)) return toast.error('Email không đúng định dạng (VD: example@mail.com)'), false;
        if (!phoneRegex.test(phoneNumber)) return toast.error('Số điện thoại không hợp lệ (VD: 0912345678)'), false;
        if (password.length < 6) return toast.error('Mật khẩu phải có ít nhất 6 ký tự'), false;
        if (password !== confirmPassword) return toast.error('Mật khẩu xác nhận không khớp'), false;
        if (!['guest', 'landlord'].includes(role)) return toast.error('Vui lòng chọn vai trò người dùng'), false;
        if (!agreed) return toast.error('Vui lòng đồng ý với Điều khoản dịch vụ để tiếp tục'), false;
        return true;
    };

    const handleSendOtp = async () => {
        if (!validateForm()) return;
        try {
            const res = await authService.sendRegisterOtp(email);
            setStep(2);
            if (res?.debugOtp) {
                console.log(`[Dev Mode] OTP: ${res.debugOtp}`);
            }
            toast.success('Đã gửi mã xác thực đến email');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể gửi OTP');
        }
    };

    const onSubmit = async (e) => {
        e.preventDefault();
        if (step === 1) return handleSendOtp();
        dispatch(register({ fullName, email, password, phoneNumber, role, otp }));
    };

    const handleGoogleLogin = async () => {
        try {
            setGoogleLoading(true);
            const url = await authService.getGoogleAuthUrl();
            window.location.href = url;
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể khởi tạo Google login');
        } finally {
            setGoogleLoading(false);
        }
    };

    return (
        <div className="flex min-h-screen bg-white font-sans">
            {/* Left: image panel */}
            <div className="relative hidden w-[58%] flex-col justify-between overflow-hidden p-14 text-white lg:flex">
                <img
                    src="https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?q=80&w=2670&auto=format&fit=crop"
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/60" />

                <Link to="/" className="relative z-10 flex flex-col items-start">
                    <span className="text-2xl font-black uppercase tracking-tighter">PropTech</span>
                    <span className="-mt-1 text-[10px] font-bold uppercase tracking-tight text-white/70">Nền tảng thuê phòng thông minh</span>
                </Link>

                <div className="relative z-10 max-w-lg">
                    <h1 className="mb-4 text-5xl font-extrabold leading-tight">
                        Nâng tầm<br />cuộc sống của bạn.
                    </h1>
                    <p className="text-[15px] leading-relaxed text-white/80">
                        Tham gia cộng đồng chủ nhà và người thuê tin dùng quản lý thông minh, yêu cầu dịch vụ tức thời và trải nghiệm sống hiện đại.
                    </p>
                </div>
            </div>

            {/* Right: form panel */}
            <div className="flex w-full items-center justify-center overflow-y-auto px-6 py-10 sm:px-12 lg:w-[42%]">
                <div className="w-full max-w-md">
                    <div className="mb-8 lg:hidden">
                        <Link to="/" className="flex flex-col items-start">
                            <span className="text-2xl font-black uppercase tracking-tighter text-blue-600">PropTech</span>
                            <span className="-mt-1 text-[10px] font-bold uppercase tracking-tight text-gray-500">Nền tảng thuê phòng thông minh</span>
                        </Link>
                    </div>

                    <div className="mb-8">
                        <h2 className="text-3xl font-bold text-gray-900">Tạo tài khoản</h2>
                        <p className="mt-2 text-sm text-gray-500">
                            {step === 1
                                ? 'Chào mừng! Vui lòng điền thông tin để bắt đầu với PropTech.'
                                : `Nhập mã xác thực đã gửi tới ${email} để hoàn tất đăng ký.`}
                        </p>
                    </div>

                    <form className="space-y-5" onSubmit={onSubmit}>
                        {step === 1 && (
                            <>
                                <div>
                                    <label className="mb-2 block text-sm font-medium text-gray-700">Bạn muốn đăng ký với tư cách?</label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <button
                                            type="button"
                                            onClick={() => handleRoleSelect('guest')}
                                            className={`relative flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all ${role === 'guest' ? 'border-blue-600 bg-blue-50' : 'border-gray-200 hover:border-gray-300'}`}
                                        >
                                            <User className={role === 'guest' ? 'text-blue-600' : 'text-gray-400'} size={22} />
                                            <span className={`text-sm font-semibold ${role === 'guest' ? 'text-blue-700' : 'text-gray-600'}`}>Người thuê</span>
                                            {role === 'guest' && (
                                                <span className="absolute -right-2 -top-2 rounded-full bg-blue-600 p-1 text-white">
                                                    <Check size={12} strokeWidth={3} />
                                                </span>
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleRoleSelect('landlord')}
                                            className={`relative flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all ${role === 'landlord' ? 'border-blue-600 bg-blue-50' : 'border-gray-200 hover:border-gray-300'}`}
                                        >
                                            <Building2 className={role === 'landlord' ? 'text-blue-600' : 'text-gray-400'} size={22} />
                                            <span className={`text-sm font-semibold ${role === 'landlord' ? 'text-blue-700' : 'text-gray-600'}`}>Chủ nhà</span>
                                            {role === 'landlord' && (
                                                <span className="absolute -right-2 -top-2 rounded-full bg-blue-600 p-1 text-white">
                                                    <Check size={12} strokeWidth={3} />
                                                </span>
                                            )}
                                        </button>
                                    </div>
                                </div>

                                <div>
                                    <label className="mb-1.5 block text-sm font-medium text-gray-700">Họ và tên</label>
                                    <div className="relative">
                                        <User className={fieldIconClass} size={18} />
                                        <input type="text" name="fullName" value={fullName} onChange={onChange} required placeholder="Nguyễn Văn A" className={inputClass} />
                                    </div>
                                </div>

                                <div>
                                    <label className="mb-1.5 block text-sm font-medium text-gray-700">Email</label>
                                    <div className="relative">
                                        <Mail className={fieldIconClass} size={18} />
                                        <input type="email" name="email" value={email} onChange={onChange} required placeholder="ban@example.com" className={inputClass} />
                                    </div>
                                </div>

                                <div>
                                    <label className="mb-1.5 block text-sm font-medium text-gray-700">Số điện thoại</label>
                                    <div className="relative">
                                        <Phone className={fieldIconClass} size={18} />
                                        <input type="text" name="phoneNumber" value={phoneNumber} onChange={onChange} required placeholder="09xx xxx xxx" className={inputClass} />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="mb-1.5 block text-sm font-medium text-gray-700">Mật khẩu</label>
                                        <div className="relative">
                                            <Lock className={fieldIconClass} size={18} />
                                            <input type="password" name="password" value={password} onChange={onChange} required placeholder="••••••••" className={inputClass} />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="mb-1.5 block text-sm font-medium text-gray-700">Xác nhận mật khẩu</label>
                                        <div className="relative">
                                            <Lock className={fieldIconClass} size={18} />
                                            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required placeholder="••••••••" className={inputClass} />
                                        </div>
                                    </div>
                                </div>

                                <label className="flex items-start gap-3 pt-1 text-sm text-gray-600">
                                    <input
                                        type="checkbox"
                                        checked={agreed}
                                        onChange={(e) => setAgreed(e.target.checked)}
                                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                    />
                                    <span>
                                        Tôi đồng ý với <span className="font-semibold text-gray-800">Điều khoản dịch vụ</span> và{' '}
                                        <span className="font-semibold text-gray-800">Chính sách bảo mật</span> về dữ liệu cá nhân của tôi.
                                    </span>
                                </label>
                            </>
                        )}

                        {step === 2 && (
                            <div>
                                <label className="mb-1.5 block text-sm font-medium text-gray-700">Mã xác thực email</label>
                                <input
                                    type="text"
                                    value={otp}
                                    onChange={(e) => setOtp(e.target.value)}
                                    required
                                    placeholder="123456"
                                    className="w-full rounded-xl border border-gray-300 px-4 py-3 text-center text-lg tracking-[0.5em] text-gray-900 placeholder-gray-300 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                />
                                <button type="button" onClick={() => setStep(1)} className="mt-3 text-xs font-semibold text-gray-500 hover:text-gray-700">
                                    ← Quay lại chỉnh sửa thông tin
                                </button>
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isLoading}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
                        >
                            {isLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <>{step === 1 ? 'Tạo tài khoản' : 'Hoàn tất đăng ký'} <span aria-hidden="true">→</span></>
                            )}
                        </button>
                    </form>

                    {step === 1 && (
                        <>
                            <div className="my-6 flex items-center gap-3">
                                <div className="h-px flex-1 bg-gray-200" />
                                <span className="text-xs font-medium uppercase tracking-wider text-gray-400">Hoặc</span>
                                <div className="h-px flex-1 bg-gray-200" />
                            </div>
                            <button
                                type="button"
                                onClick={handleGoogleLogin}
                                disabled={googleLoading}
                                className="flex w-full items-center justify-center gap-3 rounded-xl border border-gray-300 py-3 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-60"
                            >
                                {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
                                Đăng ký bằng Google
                            </button>
                        </>
                    )}

                    <p className="mt-8 text-center text-sm text-gray-600">
                        Đã có tài khoản?{' '}
                        <Link to="/login" className="font-semibold text-blue-600 hover:underline">
                            Đăng nhập
                        </Link>
                    </p>

                    <p className="mt-10 text-center text-xs text-gray-400">© 2026 PropTech</p>
                </div>
            </div>
        </div>
    );
}

export default Register;
