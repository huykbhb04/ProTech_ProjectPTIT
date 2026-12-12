import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import tenantService from '../../services/tenantService';
import billService from '../../services/billService';
import {
    Building2, Zap, Droplets, Wrench, ArrowRight,
    Wallet, MapPin, FileText, Search, Calendar,
    Users, Loader2, X
} from 'lucide-react';

const formatMoney = (value) => `${new Intl.NumberFormat('vi-VN').format(Number(value || 0))}đ`;
const formatDate = (value) => (value ? new Date(value).toLocaleDateString('vi-VN') : '—');

/* ── Quick Action Tile ── */
const QuickAction = ({ to, onClick, icon: Icon, label, desc }) => {
    const Comp = to ? Link : 'button';
    return (
        <Comp
            to={to}
            onClick={onClick}
            type={to ? undefined : 'button'}
            className="flex items-center gap-4 rounded-xl border bg-white p-6 text-left transition-all hover:shadow-md"
            style={{ borderColor: '#e2e8f0' }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#2563eb'; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#e2e8f0'; }}
        >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white" style={{ backgroundColor: '#0c1a3a' }}>
                {Icon && <Icon size={20} />}
            </div>
            <div>
                <h4 className="text-[14px] font-semibold" style={{ color: '#191b23' }}>{label}</h4>
                <p className="text-[12px]" style={{ color: '#434655' }}>{desc}</p>
            </div>
        </Comp>
    );
};

/* ── Service Price Row ── */
const ServiceRow = ({ cfg }) => (
    <div className="flex items-center justify-between border-b py-3 last:border-0" style={{ borderColor: '#f3f3fe' }}>
        <div className="flex items-center gap-3">
            <div
                className="flex h-7 w-7 items-center justify-center rounded"
                style={cfg.type === 'electricity' ? { backgroundColor: '#fef3c7', color: '#b45309' } : { backgroundColor: '#cffafe', color: '#0e7490' }}
            >
                {cfg.type === 'electricity' ? <Zap size={14} /> : <Droplets size={14} />}
            </div>
            <div>
                <span className="text-[14px] font-medium" style={{ color: '#191b23' }}>{cfg.name}</span>
                <span className="ml-1 text-[12px]" style={{ color: '#737686' }}>({cfg.type === 'electricity' ? 'kWh' : 'm³'})</span>
            </div>
        </div>
        <span className="text-[14px] font-bold" style={{ color: '#191b23' }}>{formatMoney(cfg.price)}</span>
    </div>
);

/* ── Maintenance Request Modal ── */
const MaintenanceModal = ({ onClose, onSubmitted }) => {
    const [issueDescription, setIssueDescription] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!issueDescription.trim()) return;
        setLoading(true);
        try {
            await tenantService.createMaintenanceRequest(issueDescription.trim());
            toast.success('Đã gửi yêu cầu sửa chữa thành công!');
            onSubmitted();
            onClose();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Có lỗi xảy ra khi gửi yêu cầu.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#191b23]/45 backdrop-blur-sm">
            <div className="w-full max-w-[480px] rounded-lg border bg-white shadow-xl" style={{ borderColor: 'rgba(195,198,215,0.8)' }}>
                <div className="flex items-start justify-between border-b px-6 pb-4 pt-5" style={{ borderColor: 'rgba(195,198,215,0.4)' }}>
                    <h2 className="text-[20px] font-semibold" style={{ color: '#191b23' }}>Gửi yêu cầu sửa chữa</h2>
                    <button onClick={onClose} type="button" className="rounded-lg p-1.5 hover:bg-[#f3f3fe]" style={{ color: '#434655' }} aria-label="Đóng">
                        <X size={20} />
                    </button>
                </div>
                <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
                    <div>
                        <label className="mb-1.5 block text-[14px] font-semibold" style={{ color: '#191b23' }}>Mô tả sự cố</label>
                        <textarea
                            rows={4}
                            required
                            value={issueDescription}
                            onChange={(e) => setIssueDescription(e.target.value)}
                            placeholder="Ví dụ: Vòi nước phòng tắm bị rò rỉ, bóng đèn phòng khách bị cháy..."
                            className="w-full resize-none rounded-lg border px-3.5 py-2 text-[14px] outline-none transition-all focus:ring-2"
                            style={{ borderColor: '#c3c6d7', color: '#191b23' }}
                        />
                    </div>
                    <div className="flex items-center justify-end gap-2.5">
                        <button onClick={onClose} type="button" className="rounded-lg border bg-white px-4 py-2 text-[14px] font-medium" style={{ borderColor: '#c3c6d7', color: '#434655' }}>
                            Hủy
                        </button>
                        <button
                            type="submit"
                            disabled={loading || !issueDescription.trim()}
                            className="flex items-center gap-1.5 rounded-lg px-4 py-2 text-[14px] font-medium text-white disabled:opacity-50"
                            style={{ backgroundColor: '#2563eb' }}
                        >
                            {loading && <Loader2 size={16} className="animate-spin" />}
                            {loading ? 'Đang gửi...' : 'Gửi yêu cầu'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const TenantDashboard = () => {
    const { user } = useSelector((s) => s.auth);
    const [data, setData] = useState(null);
    const [unpaidBillCount, setUnpaidBillCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);

    const loadRoom = () => {
        tenantService.getMyRoom()
            .then((res) => setData(res))
            .catch(console.error);
    };

    useEffect(() => {
        Promise.all([
            tenantService.getMyRoom(),
            billService.getTenantBills().catch(() => [])
        ]).then(([room, bills]) => {
            setData(room);
            setUnpaidBillCount(bills.filter((b) => !['paid', 'cancelled'].includes(b.status)).length);
        }).finally(() => setLoading(false));
    }, []);

    if (loading) return (
        <div className="flex h-[60vh] items-center justify-center">
            <Loader2 size={28} className="animate-spin" style={{ color: '#2563eb' }} />
        </div>
    );

    /* No active contract */
    if (!data || !data.hasContract) return (
        <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center p-8 text-center">
            <div className="mb-8 flex h-20 w-20 items-center justify-center rounded-full border" style={{ borderColor: '#c3c6d7', color: '#737686' }}>
                <Building2 size={32} />
            </div>
            <h2 className="mb-3 text-[24px] font-semibold" style={{ color: '#191b23' }}>Bạn chưa thuê phòng nào</h2>
            <p className="mb-8 text-[14px]" style={{ color: '#434655' }}>Hãy khám phá các không gian sống phù hợp với bạn ngay hôm nay.</p>
            <Link to="/guest/discover" className="flex items-center gap-2 rounded-lg px-6 py-3 text-[14px] font-medium text-white" style={{ backgroundColor: '#2563eb' }}>
                <Search size={16} /> Tìm phòng ngay
            </Link>
        </div>
    );

    const firstName = user?.full_name?.split(' ').pop() || 'bạn';

    return (
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 md:px-8 md:py-10">
            {/* Welcome */}
            <div>
                <h1 className="text-[30px] font-semibold" style={{ color: '#191b23' }}>Xin chào, {firstName} 👋</h1>
                <p className="text-[16px]" style={{ color: '#434655' }}>Chào mừng bạn trở lại với không gian sống của mình.</p>
            </div>

            {/* Rental Hero Card */}
            <div className="relative overflow-hidden rounded-xl p-8 text-white shadow-sm" style={{ background: 'linear-gradient(to bottom right, #2563eb, #004ac6)' }}>
                <div className="relative z-10">
                    <span className="mb-6 inline-flex items-center rounded-full bg-white/20 px-3 py-1 text-[12px] font-semibold">
                        <span className="mr-2 h-2 w-2 rounded-full bg-green-400" /> ĐANG THUÊ
                    </span>
                    <h2 className="mb-2 text-[32px] font-bold md:text-[40px]">Phòng {data.room_number}</h2>
                    <p className="flex max-w-md items-center gap-1.5 text-[16px] opacity-90">
                        <MapPin size={16} className="shrink-0" /> {data.building_name} · {data.address_full}
                    </p>

                    <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/20 pt-5 sm:grid-cols-4">
                        <div>
                            <p className="mb-0.5 text-[12px] opacity-75">Tòa nhà</p>
                            <p className="text-[14px] font-semibold">{data.building_name}</p>
                        </div>
                        <div>
                            <p className="mb-0.5 text-[12px] opacity-75">Diện tích</p>
                            <p className="text-[14px] font-semibold">{data.area} m²</p>
                        </div>
                        <div>
                            <p className="mb-0.5 text-[12px] opacity-75">Thời hạn hợp đồng</p>
                            <p className="text-[14px] font-semibold">{formatDate(data.contract?.start_date)} - {formatDate(data.contract?.end_date)}</p>
                        </div>
                        <div>
                            <p className="mb-0.5 text-[12px] opacity-75">Tiền cọc</p>
                            <p className="text-[14px] font-semibold">{formatMoney(data.contract?.deposit_amount)}</p>
                        </div>
                    </div>

                    <div className="mt-10 flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
                        <div>
                            <p className="mb-1 text-[12px] uppercase tracking-wider opacity-80">Giá thuê hàng tháng</p>
                            <p className="text-[30px] font-bold">
                                {formatMoney(data.contract?.monthly_price)}<span className="text-[16px] font-normal opacity-80">/tháng</span>
                            </p>
                        </div>
                        {data.contract?.contract_id && (
                            <Link
                                to={`/tenant/my-contract/${data.contract.contract_id}`}
                                className="flex items-center gap-2 rounded-lg bg-white px-6 py-3 text-[14px] font-medium shadow-sm transition-all hover:bg-[#dbe1ff]"
                                style={{ color: '#2563eb' }}
                            >
                                <FileText size={18} /> Xem hợp đồng
                            </Link>
                        )}
                    </div>
                </div>
            </div>

            {/* Quick Actions */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <QuickAction
                    to="/tenant/bills"
                    icon={Wallet}
                    label="Thanh toán hóa đơn"
                    desc={unpaidBillCount > 0 ? `${unpaidBillCount} hóa đơn chưa thanh toán` : 'Không có hóa đơn mới'}
                />
                <QuickAction
                    onClick={() => setShowMaintenanceModal(true)}
                    icon={Wrench}
                    label="Yêu cầu sửa chữa"
                    desc={data.openMaintenanceCount > 0 ? `${data.openMaintenanceCount} yêu cầu đang xử lý` : 'Gửi yêu cầu mới'}
                />
                <QuickAction
                    to="/tenant/bookings"
                    icon={Calendar}
                    label="Lịch hẹn/Đặt chỗ"
                    desc="Xem lịch sắp tới"
                />
            </div>

            {/* Service Prices */}
            {data.utility_configs?.length > 0 && (
                <section className="overflow-hidden rounded-xl border bg-white" style={{ borderColor: '#e2e8f0' }}>
                    <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: '#e2e8f0' }}>
                        <h3 className="text-[20px] font-semibold" style={{ color: '#191b23' }}>Biểu phí dịch vụ</h3>
                    </div>
                    <div className="px-6">
                        {data.utility_configs.map((cfg) => <ServiceRow key={cfg.config_id} cfg={cfg} />)}
                    </div>
                </section>
            )}

            {/* Roommate CTA */}
            <Link
                to="/tenant/roommates"
                className="relative flex flex-col items-center gap-8 overflow-hidden rounded-xl p-8 text-white md:flex-row"
                style={{ backgroundColor: '#0c1a3a' }}
            >
                <div className="relative z-10 flex-1 space-y-3">
                    <span className="text-[12px] font-semibold uppercase tracking-widest" style={{ color: '#b4c5ff' }}>Cộng đồng</span>
                    <h3 className="text-[24px] font-semibold">Bạn đang tìm người ở ghép?</h3>
                    <p className="max-w-xl text-[16px]" style={{ color: '#b9c6ef' }}>
                        Kết nối với những người có cùng phong cách sống và sở thích trong cộng đồng PropTech để chia sẻ chi phí và niềm vui.
                    </p>
                    <span className="mt-4 inline-flex items-center gap-2 rounded-lg px-6 py-3 text-[14px] font-medium text-white" style={{ backgroundColor: '#2563eb' }}>
                        Tìm bạn chung phòng ngay <ArrowRight size={16} />
                    </span>
                </div>
                <div className="relative z-10 shrink-0">
                    <Users size={64} style={{ color: '#b4c5ff' }} />
                </div>
            </Link>

            {showMaintenanceModal && (
                <MaintenanceModal
                    onClose={() => setShowMaintenanceModal(false)}
                    onSubmitted={loadRoom}
                />
            )}
        </div>
    );
};

export default TenantDashboard;
