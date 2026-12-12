import { Link } from 'react-router-dom';
import { Building2, Facebook, Headset, Landmark, Youtube } from 'lucide-react';

const ABOUT_LINKS = [
    { label: 'Giới thiệu', href: '#' },
    { label: 'Quy chế hoạt động', href: '#' },
    { label: 'Quy định sử dụng', href: '#' },
    { label: 'Chính sách bảo mật', href: '#' },
    { label: 'Liên hệ', href: '#' },
];

const SUPPORT_LINKS = [
    { label: 'Câu hỏi thường gặp', href: '#' },
    { label: 'Hướng dẫn đăng tin', href: '#' },
    { label: 'Bảng giá dịch vụ', to: '/guest/services-price' },
    { label: 'Quy định đăng tin', href: '#' },
    { label: 'Giải quyết khiếu nại', href: '#' },
];

const PAYMENT_METHODS = [
    { label: 'VISA', color: '#191b23' },
    { label: 'Mastercard', color: '#943700' },
    { label: 'VietQR', color: '#191b23' },
    { label: 'MoMo', color: '#ba1a1a' },
    { label: 'ZaloPay', color: '#2563eb' },
    { label: 'VNPay', color: '#191b23' },
];

const FooterLink = ({ label, href, to }) => (
    <li>
        {to ? (
            <Link className="text-[14px] transition-colors hover:text-[#2563eb]" style={{ color: '#434655' }} to={to}>{label}</Link>
        ) : (
            <a className="text-[14px] transition-colors hover:text-[#2563eb]" style={{ color: '#434655' }} href={href}>{label}</a>
        )}
    </li>
);

const SocialButton = ({ label, icon, href = '#' }) => (
    <a
        href={href}
        aria-label={label}
        className="flex h-10 w-10 items-center justify-center rounded-full border transition-colors hover:text-white"
        style={{ borderColor: 'rgba(195,198,215,0.7)', backgroundColor: '#f3f3fe', color: '#0c1a3a' }}
        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#2563eb'; e.currentTarget.style.borderColor = '#2563eb'; }}
        onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#f3f3fe'; e.currentTarget.style.borderColor = 'rgba(195,198,215,0.7)'; }}
    >
        {icon}
    </a>
);

const Footer = () => (
    <footer className="w-full border-t" style={{ backgroundColor: '#ffffff', borderColor: 'rgba(195,198,215,0.6)' }}>
        <div className="mx-auto max-w-[1280px] px-4 py-12 md:px-8">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4 lg:gap-6">
                {/* Brand & about */}
                <div className="flex flex-col gap-5">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: '#2563eb' }}>
                            <Building2 size={20} color="#ffffff" />
                        </div>
                        <div>
                            <span className="block text-[20px] font-bold leading-none tracking-tight" style={{ color: '#0c1a3a' }}>PropTech</span>
                            <span className="mt-0.5 block text-[12px] font-semibold" style={{ color: '#2563eb' }}>Nền tảng thuê phòng thông minh</span>
                        </div>
                    </div>
                    <p className="text-[14px] leading-6" style={{ color: '#434655' }}>
                        Giải pháp tìm kiếm, quản lý và thanh toán tiền phòng trọ, căn hộ dịch vụ minh bạch, nhanh chóng và an toàn.
                    </p>
                    <div>
                        <h3 className="mb-3 text-[12px] font-bold tracking-wider" style={{ color: '#0c1a3a' }}>VỀ PROPTECH</h3>
                        <ul className="space-y-2.5">
                            {ABOUT_LINKS.map(link => <FooterLink key={link.label} {...link} />)}
                        </ul>
                    </div>
                </div>

                {/* Customer support */}
                <div className="flex flex-col">
                    <h3 className="mb-4 text-[12px] font-bold tracking-wider" style={{ color: '#0c1a3a' }}>DÀNH CHO KHÁCH HÀNG</h3>
                    <ul className="space-y-2.5">
                        {SUPPORT_LINKS.map(link => <FooterLink key={link.label} {...link} />)}
                    </ul>
                </div>

                {/* Payment methods */}
                <div className="flex flex-col">
                    <h3 className="mb-4 text-[12px] font-bold tracking-wider" style={{ color: '#0c1a3a' }}>PHƯƠNG THỨC THANH TOÁN</h3>
                    <div className="grid grid-cols-3 gap-2.5">
                        {PAYMENT_METHODS.map(pm => (
                            <div
                                key={pm.label}
                                className="flex h-10 items-center justify-center rounded-lg border px-2"
                                style={{ borderColor: 'rgba(195,198,215,0.7)', backgroundColor: 'rgba(243,243,254,0.5)' }}
                            >
                                <span className="text-[11px] font-bold" style={{ color: pm.color }}>{pm.label}</span>
                            </div>
                        ))}
                    </div>
                    <div className="mt-3 flex items-center gap-2" style={{ color: '#434655' }}>
                        <Landmark size={18} style={{ color: '#2563eb' }} />
                        <span className="text-[14px]">Hỗ trợ chuyển khoản ngân hàng 24/7</span>
                    </div>
                </div>

                {/* Social & contact */}
                <div className="flex flex-col">
                    <h3 className="mb-4 text-[12px] font-bold tracking-wider" style={{ color: '#0c1a3a' }}>THEO DÕI PROPTECH</h3>
                    <div className="flex items-center gap-3">
                        <SocialButton label="Facebook" icon={<Facebook size={18} />} />
                        <SocialButton label="YouTube" icon={<Youtube size={18} />} />
                        <SocialButton label="Zalo" icon={<span className="text-[13px] font-bold">Zalo</span>} />
                        <SocialButton label="TikTok" icon={<span className="text-[11px] font-bold">TikTok</span>} />
                    </div>
                    <div className="mt-6 rounded-xl border p-4" style={{ backgroundColor: '#f3f3fe', borderColor: 'rgba(195,198,215,0.5)' }}>
                        <div className="mb-1 flex items-center gap-2" style={{ color: '#0c1a3a' }}>
                            <Headset size={18} style={{ color: '#2563eb' }} />
                            <span className="text-[14px] font-semibold">Tổng đài hỗ trợ</span>
                        </div>
                        <p className="text-[14px] font-semibold" style={{ color: '#2563eb' }}>0333 803 799</p>
                        <p className="mt-0.5 text-[14px]" style={{ color: '#434655' }}>protech4y@gmail.com</p>
                    </div>
                </div>
            </div>

            {/* Org info & copyright */}
            <div className="mt-10 flex flex-col gap-6 border-t pt-8 lg:flex-row lg:items-center lg:justify-between" style={{ borderColor: 'rgba(195,198,215,0.6)' }}>
                <div className="space-y-1.5">
                    <p className="text-[14px] font-bold" style={{ color: '#0c1a3a' }}>HỌC VIỆN CÔNG NGHỆ BƯU CHÍNH VIỄN THÔNG</p>
                    <p className="text-[14px]" style={{ color: '#434655' }}>Địa chỉ: Trần Phú, Hà Đông, Hà Nội</p>
                    <p className="text-[14px]" style={{ color: '#434655' }}>
                        Tổng đài CSKH: <span className="font-medium" style={{ color: '#2563eb' }}>0333 803 799</span> - Email: <span className="font-medium" style={{ color: '#2563eb' }}>protech4y@gmail.com</span>
                    </p>
                    <p className="pt-1 text-[12px]" style={{ color: '#737686' }}>© {new Date().getFullYear()} PropTech - Học Viện Công Nghệ Bưu Chính Viễn Thông. All rights reserved.</p>
                </div>
            </div>
        </div>
    </footer>
);

export default Footer;
