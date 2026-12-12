import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigate, Link, useSearchParams, useLocation } from 'react-router-dom';
import { login, reset, googleLogin } from '../features/auth/authSlice';
import authService from '../services/authService';
import { ShieldCheck, Eye, EyeOff, Loader2, Lock, Mail, HeadphonesIcon, Sparkles } from 'lucide-react';
import { toast } from 'react-hot-toast';

const GoogleIcon = () => (
    <svg viewBox="0 0 24 24" width="18" height="18" xmlns="http://www.w3.org/2000/svg">
        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
);

const inputClass = 'w-full rounded-xl border border-gray-300 py-3 pl-11 pr-4 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors';

function Login() {
    const [formData, setFormData] = useState({ email: '', password: '' });
    const [showPass, setShowPass] = useState(false);
    const [isForgotPassword, setIsForgotPassword] = useState(false);
    const [forgotStep, setForgotStep] = useState(1); // 1: email, 2: otp+new password, 3: done
    const [forgotEmail, setForgotEmail] = useState('');
    const [forgotOtp, setForgotOtp] = useState('');
    const [forgotNewPassword, setForgotNewPassword] = useState('');
    const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
    const [forgotLoading, setForgotLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);
    const [loginError, setLoginError] = useState('');
    const [searchParams] = useSearchParams();

    const { email, password } = formData;
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const { user, isLoading, isError, isSuccess, message } = useSelector((s) => s.auth);

    const location = useLocation();
    const [from, setFrom] = useState('/');

    useEffect(() => {
        const routeStateFrom = location.state?.from?.pathname;
        if (routeStateFrom) {
            sessionStorage.setItem('redirect_to', routeStateFrom);
            setFrom(routeStateFrom);
        } else {
            const savedFrom = sessionStorage.getItem('redirect_to');
            if (savedFrom) {
                setFrom(savedFrom);
            }
        }
    }, [location.state]);

    useEffect(() => {
        const code = searchParams.get('code');
        if (!code) return;

        (async () => {
            try {
                const result = await dispatch(googleLogin(code)).unwrap();
                if (result?.token) {
                    sessionStorage.removeItem('redirect_to');
                    const destination = from === '/' && result?.user?.role === 'tenant' ? '/tenant/dashboard' : from;
                    navigate(destination, { replace: true });
                }
            } catch (error) {
                toast.error(error || 'Đăng nhập Google thất bại');
                navigate('/login', { replace: true });
            }
        })();
    }, [searchParams, dispatch, navigate, from]);

    useEffect(() => {
        if (isError) {
            const errMsg = message || 'Sai email hoặc mật khẩu, Vui lòng thử lại';
            setLoginError(errMsg);
            toast.error(errMsg);
        }
        if (isSuccess || user) {
            sessionStorage.removeItem('redirect_to');
            // Người thuê đã ký hợp đồng vào thẳng Tổng quan; không ghi đè đích đến nếu có liên kết sâu cụ thể.
            const destination = from === '/' && user?.role === 'tenant' ? '/tenant/dashboard' : from;
            navigate(destination, { replace: true });
        }
        dispatch(reset());
    }, [user, isError, isSuccess, message, navigate, dispatch, from]);

    const onChange = (e) => {
        if (loginError) setLoginError('');
        setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    };
    const onSubmit = (e) => {
        e.preventDefault();
        setLoginError('');
        dispatch(login({ email, password }));
    };
    const resetForgotState = () => {
        setIsForgotPassword(false);
        setForgotStep(1);
        setForgotEmail('');
        setForgotOtp('');
        setForgotNewPassword('');
        setForgotConfirmPassword('');
    };

    const handleSendResetOtp = async (e) => {
        e.preventDefault();
        if (!forgotEmail.trim()) return toast.error('Vui lòng nhập email');
        setForgotLoading(true);
        try {
            const res = await authService.forgotPassword(forgotEmail);
            if (res?.debugOtp) console.log(`[Dev Mode] Reset OTP: ${res.debugOtp}`);
            toast.success('Đã gửi mã xác thực đến email');
            setForgotStep(2);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể gửi mã xác thực');
        } finally {
            setForgotLoading(false);
        }
    };

    const handleResetPassword = async (e) => {
        e.preventDefault();
        if (!forgotOtp.trim()) return toast.error('Vui lòng nhập mã xác thực');
        if (forgotNewPassword.length < 6) return toast.error('Mật khẩu mới phải có ít nhất 6 ký tự');
        if (forgotNewPassword !== forgotConfirmPassword) return toast.error('Mật khẩu xác nhận không khớp');

        setForgotLoading(true);
        try {
            await authService.resetPassword({ email: forgotEmail, otp: forgotOtp, newPassword: forgotNewPassword });
            toast.success('Đặt lại mật khẩu thành công!');
            setForgotStep(3);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể đặt lại mật khẩu');
        } finally {
            setForgotLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        try {
            setGoogleLoading(true);
            const url = await authService.getGoogleAuthUrl();
            if (!url) {
                toast.error('Google OAuth chưa được cấu hình ở backend');
                return;
            }
            window.location.href = url;
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể khởi tạo Google login');
        } finally {
            setGoogleLoading(false);
        }
    };

    return (
        <div className="flex min-h-screen bg-white font-sans">
            {/* Left: form panel */}
            <div className="flex w-full items-center justify-center overflow-y-auto px-6 py-10 sm:px-12 lg:w-[42%]">
                <div className="w-full max-w-md">
                    <Link to="/" className="mb-10 flex flex-col items-start">
                        <span className="text-2xl font-black uppercase tracking-tighter text-blue-600">PropTech</span>
                        <span className="-mt-1 text-[10px] font-bold uppercase tracking-tight text-gray-500">Nền tảng thuê phòng thông minh</span>
                    </Link>

                    {!isForgotPassword ? (
                        <div>
                            <div className="mb-8">
                                <h2 className="text-3xl font-bold text-gray-900">Chào mừng trở lại</h2>
                                <p className="mt-2 text-sm text-gray-500">Vui lòng nhập thông tin để truy cập hệ thống của bạn.</p>
                            </div>

                            <form className="space-y-5" onSubmit={onSubmit}>
                                {loginError && (
                                    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
                                        {loginError}
                                    </div>
                                )}
                                <div>
                                    <label className="mb-1.5 block text-sm font-medium text-gray-700">Email</label>
                                    <div className="relative">
                                        <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                        <input type="email" name="email" value={email} onChange={onChange} required placeholder="ban@example.com" className={inputClass} />
                                    </div>
                                </div>

                                <div>
                                    <div className="mb-1.5 flex items-center justify-between">
                                        <label className="text-sm font-medium text-gray-700">Mật khẩu</label>
                                        <button type="button" onClick={() => setIsForgotPassword(true)} className="text-xs font-semibold text-blue-600 hover:underline">
                                            Quên mật khẩu?
                                        </button>
                                    </div>
                                    <div className="relative">
                                        <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                        <input
                                            type={showPass ? 'text' : 'password'}
                                            name="password"
                                            value={password}
                                            onChange={onChange}
                                            required
                                            placeholder="••••••••"
                                            className={`${inputClass} pr-11`}
                                        />
                                        <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                                            {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={isLoading}
                                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
                                >
                                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Đăng nhập'}
                                </button>
                            </form>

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
                                Đăng nhập bằng Google
                            </button>

                            <p className="mt-8 text-center text-sm text-gray-600">
                                Chưa có tài khoản?{' '}
                                <Link to="/register" className="font-semibold text-blue-600 hover:underline">
                                    Đăng ký ngay
                                </Link>
                            </p>
                        </div>
                    ) : (
                        <div>
                            <div className="mb-8">
                                <h2 className="text-3xl font-bold text-gray-900">Khôi phục mật khẩu</h2>
                                <p className="mt-2 text-sm text-gray-500">
                                    {forgotStep === 1 && 'Nhập email để nhận mã xác thực.'}
                                    {forgotStep === 2 && 'Nhập mã xác thực và mật khẩu mới.'}
                                    {forgotStep === 3 && 'Hoàn tất khôi phục mật khẩu.'}
                                </p>
                            </div>

                            {forgotStep === 1 && (
                                <form className="space-y-5" onSubmit={handleSendResetOtp}>
                                    <div>
                                        <label className="mb-1.5 block text-sm font-medium text-gray-700">Email</label>
                                        <div className="relative">
                                            <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                            <input type="email" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} required placeholder="ban@example.com" className={inputClass} />
                                        </div>
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={forgotLoading}
                                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
                                    >
                                        {forgotLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Gửi mã xác thực'}
                                    </button>
                                </form>
                            )}

                            {forgotStep === 2 && (
                                <form className="space-y-5" onSubmit={handleResetPassword}>
                                    <div>
                                        <label className="mb-1.5 block text-sm font-medium text-gray-700">Mã xác thực email</label>
                                        <input
                                            type="text"
                                            value={forgotOtp}
                                            onChange={(e) => setForgotOtp(e.target.value)}
                                            required
                                            placeholder="123456"
                                            className="w-full rounded-xl border border-gray-300 px-4 py-3 text-center text-lg tracking-[0.5em] text-gray-900 placeholder-gray-300 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1.5 block text-sm font-medium text-gray-700">Mật khẩu mới</label>
                                        <div className="relative">
                                            <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                            <input type="password" value={forgotNewPassword} onChange={(e) => setForgotNewPassword(e.target.value)} required placeholder="••••••••" className={inputClass} />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="mb-1.5 block text-sm font-medium text-gray-700">Xác nhận mật khẩu mới</label>
                                        <div className="relative">
                                            <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                            <input type="password" value={forgotConfirmPassword} onChange={(e) => setForgotConfirmPassword(e.target.value)} required placeholder="••••••••" className={inputClass} />
                                        </div>
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={forgotLoading}
                                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
                                    >
                                        {forgotLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Đặt lại mật khẩu'}
                                    </button>
                                    <button type="button" onClick={handleSendResetOtp} disabled={forgotLoading} className="w-full text-xs font-semibold text-gray-500 hover:text-gray-700">
                                        Gửi lại mã xác thực
                                    </button>
                                </form>
                            )}

                            {forgotStep === 3 && (
                                <button
                                    type="button"
                                    onClick={resetForgotState}
                                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
                                >
                                    Về trang đăng nhập
                                </button>
                            )}

                            {forgotStep !== 3 && (
                                <button type="button" onClick={resetForgotState} className="mt-6 w-full text-xs font-semibold text-gray-500 hover:text-gray-700">
                                    ← Quay lại đăng nhập
                                </button>
                            )}
                        </div>
                    )}

                    <p className="mt-10 text-center text-xs text-gray-400">© 2026 PropTech</p>
                </div>
            </div>

            {/* Right: image panel */}
            <div className="relative hidden w-[58%] flex-col justify-between overflow-hidden p-14 text-white lg:flex">
                <img
                    src="https://images.unsplash.com/photo-1600210491892-03d54c0aaf87?q=80&w=2670&auto=format&fit=crop"
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-br from-blue-900/90 via-blue-800/60 to-black/70" />

                <div className="relative z-10 flex justify-end">
                    <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold backdrop-blur-sm">
                        <ShieldCheck size={14} /> Bảo mật thông tin người dùng
                    </div>
                </div>

                <div className="relative z-10 max-w-lg">
                    <h1 className="mb-4 text-5xl font-extrabold leading-tight">Nâng tầm trải nghiệm sống của bạn.</h1>
                    <p className="mb-8 text-[15px] leading-relaxed text-white/80">
                        Truy cập dịch vụ nhà ở, yêu cầu bảo trì và thanh toán an toàn trong một nền tảng duy nhất, dành cho chủ nhà và người thuê hiện đại.
                    </p>
                    <div className="flex flex-wrap gap-3 border-t border-white/15 pt-6 text-xs font-semibold text-white/80">
                        <span className="inline-flex items-center gap-1.5"><Lock size={13} /> Bảo mật 2 lớp</span>
                        <span className="inline-flex items-center gap-1.5"><HeadphonesIcon size={13} /> Hỗ trợ 24/7</span>
                        <span className="inline-flex items-center gap-1.5"><Sparkles size={13} /> Quản lý thông minh</span>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default Login;
