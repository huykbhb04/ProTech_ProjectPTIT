import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    Search, Loader, Plus, ChevronLeft, ChevronRight as ChevronRightIcon, Bell,
    FilePen, FileSpreadsheet, ScrollText, BadgeCheck, ArrowRight, X, Trash2
} from 'lucide-react';
import contractService from '../../services/contractService';
import notificationService from '../../services/notificationService';
import { toast } from 'react-hot-toast';

const TopAppBar = ({ unreadCount }) => (
    <header
        className="fixed top-16 md:top-0 left-0 md:left-[260px] right-0 h-20 flex items-center justify-between px-4 md:px-6 z-30 border-b"
        style={{ backgroundColor: '#faf8ff', borderColor: '#e2e8f0' }}
    >
        <h2 className="text-[20px] font-semibold text-[#0c1a3a]">Hợp đồng</h2>
        <Link to="/landlord/notifications" className="p-1.5 rounded-full hover:bg-[#f1f4fb] transition-all relative">
            <Bell style={{ color: '#434655', width: 20, height: 20 }} />
            {unreadCount > 0 && <span className="absolute top-1 right-1 w-2 h-2 rounded-full border-2" style={{ backgroundColor: '#ba1a1a', borderColor: '#faf8ff' }} />}
        </Link>
    </header>
);

/* ── Stat Card ── */
const StatCard = ({ icon, iconBg, label, value }) => (
    <div
        className="bg-white rounded-xl border flex items-center gap-4 p-4"
        style={{ borderColor: '#e2e8f0' }}
    >
        <div
            className="w-12 h-12 rounded-full flex items-center justify-center"
            style={{ backgroundColor: iconBg }}
        >
            {icon}
        </div>
        <div>
            <p className="text-[11.5px] font-semibold text-[#434655] uppercase tracking-wider">{label}</p>
            <p className="text-[20px] font-bold text-[#0c1a3a]">{value}</p>
        </div>
    </div>
);

/* ── Filter Tab ── */
const FilterTab = ({ active, label, onClick }) => (
    <button
        onClick={onClick}
        className={`px-4 py-2 rounded-full text-sm font-semibold transition-all ${
            active
                ? 'bg-[#2563eb] text-white'
                : 'text-[#434655] hover:bg-[#f1f4fb]'
        }`}
    >
        {label}
    </button>
);

/* ── Status Badge ── */
const StatusBadge = ({ status }) => {
    const statusMap = {
        draft: { label: 'Bản nháp', bg: '#e2e8f0', color: '#737686' },
        signed_by_tenant: { label: 'Chờ xác nhận', bg: '#e0e7ff', color: '#4338ca' },
        active: { label: 'Đang hoạt động', bg: '#dcfce7', color: '#15803d' },
        cancelled: { label: 'Đã từ chối', bg: '#fee2e2', color: '#dc2626' },
        terminated: { label: 'Đã hủy', bg: '#fee2e2', color: '#dc2626' },
        expired: { label: 'Hết hạn', bg: '#e2e8f0', color: '#737686' }
    };
    const s = statusMap[status] || { label: status, bg: '#e2e8f0', color: '#737686' };

    return (
        <span
            className="px-3 py-1 rounded-full text-[11.5px] font-semibold"
            style={{ backgroundColor: s.bg, color: s.color }}
        >
            {s.label}
        </span>
    );
};

/* ── Pagination ── */
const Pagination = ({ currentPage, totalPages, totalItems, shownCount, onPageChange }) => {
    const maxButtons = 5;
    let start = Math.max(1, currentPage - 2);
    const end = Math.min(totalPages, start + maxButtons - 1);
    start = Math.max(1, end - maxButtons + 1);
    const pages = Array.from({ length: end - start + 1 }, (_, i) => start + i);

    return (
        <div className="flex items-center justify-between px-6 py-4 border-t" style={{ borderColor: '#e2e8f0', backgroundColor: '#f8fafc' }}>
            <span className="text-[11.5px] text-[#737686]">Hiển thị {shownCount} trên {totalItems} hợp đồng</span>
            <div className="flex items-center gap-1">
                <button
                    onClick={() => onPageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                    className="p-2 rounded hover:bg-[#f1f4fb] disabled:opacity-30"
                >
                    <ChevronLeft style={{ width: 16, height: 16, color: '#737686' }} />
                </button>
                {pages.map(page => (
                    <button
                        key={page}
                        onClick={() => onPageChange(page)}
                        className={`w-8 h-8 rounded text-[11.5px] font-bold flex items-center justify-center transition-colors ${
                            currentPage === page ? 'bg-[#2563eb] text-white' : 'hover:bg-[#f1f4fb]'
                        }`}
                    >
                        {page}
                    </button>
                ))}
                <button
                    onClick={() => onPageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    className="p-2 rounded hover:bg-[#f1f4fb] disabled:opacity-30"
                >
                    <ChevronRightIcon style={{ width: 16, height: 16, color: '#737686' }} />
                </button>
            </div>
        </div>
    );
};

const FILTERS = [
    { id: 'all', label: 'Tất cả' },
    { id: 'draft', label: 'Bản nháp' },
    { id: 'signed_by_tenant', label: 'Chờ ký' },
    { id: 'active', label: 'Đang hoạt động' },
];

const ContractCreateModal = ({ open, onClose, onCreated }) => {
    const [options, setOptions] = useState([]);
    const [templates, setTemplates] = useState([]);
    const [buildingId, setBuildingId] = useState('');
    const [roomId, setRoomId] = useState('');
    const [templateKey, setTemplateKey] = useState('room-rental-vn');
    const [content, setContent] = useState(null);
    const [form, setForm] = useState({ monthly_price: '', deposit_amount: '' });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        Promise.all([contractService.getLandlordCreationOptions(), contractService.getTemplates()])
            .then(([optionRows, templateRows]) => {
                setOptions(optionRows);
                setTemplates(templateRows);
                if (templateRows[0]) setContent(JSON.parse(JSON.stringify(templateRows[0])));
            })
            .catch(error => toast.error(error.response?.data?.message || 'Không thể tải dữ liệu tạo hợp đồng.'));
    }, [open]);

    const buildings = [...new Map(options.map(row => [row.building_id, row])).values()];
    const rooms = options.filter(row => String(row.building_id) === String(buildingId) && row.room_status === 'available');
    const selectedRoom = rooms.find(row => String(row.room_id) === String(roomId));

    const chooseTemplate = key => {
        setTemplateKey(key);
        const selected = templates.find(template => template.key === key);
        setContent(selected ? JSON.parse(JSON.stringify(selected)) : { key: null, name: 'Hợp đồng tùy chỉnh', sections: [{ heading: '', body: '' }] });
    };

    const updateSection = (index, field, value) => setContent(prev => ({
        ...prev,
        sections: prev.sections.map((section, i) => i === index ? { ...section, [field]: value } : section)
    }));

    const handleCreate = async event => {
        event.preventDefault();
        if (!selectedRoom || !content) return toast.error('Vui lòng chọn tòa nhà, phòng và nội dung hợp đồng.');
        try {
            setSaving(true);
            const result = await contractService.createForLandlord({
                buildingId: Number(buildingId), roomId: Number(roomId),
                templateKey: templateKey || null, contract_content: content,
                monthly_price: Number(form.monthly_price), deposit_amount: Number(form.deposit_amount)
            });
            toast.success('Đã tạo bản nháp hợp đồng.');
            onCreated(result.contractId);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể tạo hợp đồng.');
        } finally {
            setSaving(false);
        }
    };

    if (!open) return null;
    return (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={onClose} />
            <form onSubmit={handleCreate} className="relative bg-white rounded-2xl shadow-xl w-full max-w-5xl max-h-[92vh] overflow-y-auto p-6 space-y-5">
                <div className="flex justify-between items-center"><div><p className="text-xs font-bold uppercase tracking-wider text-indigo-500">Pháp lý</p><h2 className="text-2xl font-bold text-gray-900">Tạo hợp đồng mới</h2></div><button type="button" onClick={onClose}><X /></button></div>
                <div className="grid md:grid-cols-3 gap-3">
                    <select required value={buildingId} onChange={e => { setBuildingId(e.target.value); setRoomId(''); }} className="border rounded-xl px-3 py-3"><option value="">Chọn tòa nhà</option>{buildings.map(row => <option key={row.building_id} value={row.building_id}>{row.building_name}</option>)}</select>
                    <select required value={roomId} onChange={e => { setRoomId(e.target.value); const room = rooms.find(item => String(item.room_id) === e.target.value); if (room) setForm(prev => ({ ...prev, monthly_price: room.base_price, deposit_amount: room.base_price })); }} className="border rounded-xl px-3 py-3"><option value="">Chọn phòng</option>{rooms.map(row => <option key={row.room_id} value={row.room_id}>Phòng {row.room_number} · {Number(row.base_price).toLocaleString('vi-VN')}đ</option>)}</select>
                </div>
                <p className="text-sm text-gray-600">Ngày thuê và thời hạn sẽ do người thuê điền khi nhận và ký hợp đồng online.</p>
                <div className="grid md:grid-cols-2 gap-3"><input required type="number" min="1" placeholder="Giá thuê/tháng" value={form.monthly_price} onChange={e => setForm({ ...form, monthly_price: e.target.value })} className="border rounded-xl px-3 py-3" /><input required type="number" min="0" placeholder="Tiền cọc" value={form.deposit_amount} onChange={e => setForm({ ...form, deposit_amount: e.target.value })} className="border rounded-xl px-3 py-3" /></div>
                <div className="flex gap-2 flex-wrap"><button type="button" onClick={() => chooseTemplate('room-rental-vn')} className={`px-4 py-2 rounded-xl text-sm font-bold ${templateKey === 'room-rental-vn' ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700'}`}>Dùng mẫu đề xuất</button><button type="button" onClick={() => chooseTemplate(null)} className={`px-4 py-2 rounded-xl text-sm font-bold ${!templateKey ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}>Tạo mới hoàn toàn</button></div>
                <div className="rounded-xl border bg-gray-50 p-4 space-y-3"><div className="flex justify-between items-center"><h3 className="font-bold">Nội dung hợp đồng (có thể chỉnh sửa)</h3><button type="button" onClick={() => setContent(prev => ({ ...prev, sections: [...prev.sections, { heading: '', body: '' }] }))} className="text-indigo-600 text-sm font-bold">+ Thêm mục</button></div>{content?.sections?.map((section, index) => <div key={index} className="bg-white border rounded-xl p-3 space-y-2"><div className="flex gap-2"><input value={section.heading} onChange={e => updateSection(index, 'heading', e.target.value)} placeholder="Tiêu đề mục" className="flex-1 border rounded-lg px-3 py-2 font-bold" /><button type="button" onClick={() => setContent(prev => ({ ...prev, sections: prev.sections.filter((_, i) => i !== index) }))} className="text-red-500"><Trash2 size={17} /></button></div><textarea value={section.body} onChange={e => updateSection(index, 'body', e.target.value)} rows="3" placeholder="Nội dung mục" className="w-full border rounded-lg px-3 py-2" /></div>)}</div>
                <div className="flex justify-end gap-3"><button type="button" onClick={onClose} className="px-5 py-3 rounded-xl border font-bold">Hủy</button><button disabled={saving} className="px-5 py-3 rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-50">{saving ? 'Đang tạo...' : 'Tạo bản nháp'}</button></div>
            </form>
        </div>
    );
};

const LandlordContracts = () => {
    const navigate = useNavigate();
    const [contracts, setContracts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('all');
    const [search, setSearch] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [showCreate, setShowCreate] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const LIMIT = 10;

    useEffect(() => {
        contractService.getLandlordContracts()
            .then(setContracts)
            .catch(console.error)
            .finally(() => setLoading(false));
        notificationService.getNotifications()
            .then((list) => setUnreadCount((list || []).filter((n) => !n.is_read).length))
            .catch(() => {});
    }, []);

    const filtered = contracts.filter(c => {
        const matchFilter = filter === 'all' || c.status === filter;
        const q = search.toLowerCase();
        const matchSearch = !q ||
            c.tenant_name?.toLowerCase().includes(q) ||
            c.room_number?.toLowerCase().includes(q) ||
            c.building_name?.toLowerCase().includes(q);
        return matchFilter && matchSearch;
    });

    const totalPages = Math.ceil(filtered.length / LIMIT) || 1;
    const paginated = filtered.slice((currentPage - 1) * LIMIT, currentPage * LIMIT);

    const stats = {
        total: contracts.length,
        draft: contracts.filter(c => c.status === 'draft').length,
        pending: contracts.filter(c => c.status === 'signed_by_tenant').length,
        active: contracts.filter(c => c.status === 'active').length,
    };

    const handleLandlordAction = async (contractId, action) => {
        if (action === 'reject' && !window.confirm('Từ chối hợp đồng này? Người thuê sẽ phải ký lại từ đầu nếu muốn tiếp tục.')) return;
        if (action === 'cancel' && !window.confirm('Hủy hợp đồng đang hoạt động này? Phòng sẽ được trả về trạng thái trống. Thao tác này không thể hoàn tác.')) return;
        try {
            if (action === 'confirm') await contractService.landlordSign(contractId);
            if (action === 'reject') await contractService.landlordReject(contractId);
            if (action === 'cancel') await contractService.landlordCancel(contractId);
            const refreshed = await contractService.getLandlordContracts();
            setContracts(refreshed);
            toast.success(
                action === 'confirm' ? 'Đã xác nhận và kích hoạt hợp đồng.' :
                action === 'reject' ? 'Đã từ chối hợp đồng.' :
                'Đã hủy hợp đồng.'
            );
        } catch (error) {
            console.error(error);
            toast.error(error.response?.data?.message || 'Không thể thực hiện thao tác này.');
        }
    };

    return (
        <div
            className="min-h-screen pb-20 pt-20"
            style={{
                backgroundColor: '#faf8ff',
                fontFamily: "'Be Vietnam Pro', sans-serif",
                paddingLeft: '24px',
                paddingRight: '24px',
                maxWidth: '1280px',
                margin: '0 auto'
            }}
        >
            <TopAppBar unreadCount={unreadCount} />
            {/* Header */}
            <div className="flex items-end justify-between mb-6 mt-2">
                <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#737686] mb-1">Pháp lý</p>
                    <h1 className="text-[24px] font-semibold text-[#0c1a3a] leading-8">Hợp đồng</h1>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => setShowCreate(true)}
                        className="px-4 py-2 rounded-lg text-white text-sm font-semibold hover:opacity-90 transition-all"
                        style={{ backgroundColor: '#2563eb' }}
                    >
                        <Plus style={{ width: 16, height: 16, display: 'inline', marginRight: 4 }} />
                        Tạo hợp đồng mới
                    </button>
                </div>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                <StatCard
                    icon={<ScrollText style={{ color: '#2563eb', width: 20, height: 20 }} />}
                    iconBg="#eff4ff"
                    label="Tổng hợp đồng"
                    value={stats.total}
                />
                <StatCard
                    icon={<FileSpreadsheet style={{ color: '#737686', width: 20, height: 20 }} />}
                    iconBg="#e2e8f0"
                    label="Bản nháp"
                    value={stats.draft}
                />
                <StatCard
                    icon={<FilePen style={{ color: '#4338ca', width: 20, height: 20 }} />}
                    iconBg="#e0e7ff"
                    label="Chờ ký"
                    value={stats.pending}
                />
                <StatCard
                    icon={<BadgeCheck style={{ color: '#15803d', width: 20, height: 20 }} />}
                    iconBg="#dcfce7"
                    label="Đang hoạt động"
                    value={stats.active}
                />
            </div>

            {/* Filter & Search */}
            <div
                className="bg-white p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4 mb-6"
                style={{ borderColor: '#e2e8f0' }}
            >
                <div
                    className="flex items-center px-4 py-2 rounded-lg border w-full md:w-[400px]"
                    style={{ borderColor: '#e2e8f0', backgroundColor: '#f3f5fc' }}
                >
                    <Search style={{ width: 16, height: 16, color: '#737686', marginRight: 8 }} />
                    <input
                        type="text"
                        placeholder="Tìm kiếm theo tên người thuê, số phòng..."
                        className="bg-transparent border-none outline-none text-sm w-full"
                        style={{ color: '#0c1a3a' }}
                        value={search}
                        onChange={e => { setSearch(e.target.value); setCurrentPage(1); }}
                    />
                </div>
                <div className="flex items-center gap-1 p-1 rounded-full" style={{ backgroundColor: '#f3f5fc' }}>
                    {FILTERS.map(f => (
                        <FilterTab
                            key={f.id}
                            label={f.label}
                            active={filter === f.id}
                            onClick={() => { setFilter(f.id); setCurrentPage(1); }}
                        />
                    ))}
                </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-[14px] border overflow-hidden" style={{ borderColor: '#e2e8f0' }}>
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead style={{ backgroundColor: '#f3f5fc' }}>
                            <tr className="border-b" style={{ borderColor: '#e2e8f0' }}>
                                <th className="px-6 py-4 text-[14px] font-semibold text-[#434655] border-b" style={{ borderColor: '#e2e8f0' }}>Mã hợp đồng</th>
                                <th className="px-6 py-4 text-[14px] font-semibold text-[#434655] border-b" style={{ borderColor: '#e2e8f0' }}>Người thuê</th>
                                <th className="px-6 py-4 text-[14px] font-semibold text-[#434655] border-b" style={{ borderColor: '#e2e8f0' }}>Phòng / Tòa nhà</th>
                                <th className="px-6 py-4 text-[14px] font-semibold text-[#434655] border-b" style={{ borderColor: '#e2e8f0' }}>Thời hạn</th>
                                <th className="px-6 py-4 text-[14px] font-semibold text-[#434655] border-b" style={{ borderColor: '#e2e8f0' }}>Trạng thái</th>
                                <th className="px-6 py-4 text-[14px] font-semibold text-[#434655] border-b text-right" style={{ borderColor: '#e2e8f0' }}>Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y" style={{ borderColor: '#e2e8f0' }}>
                            {loading ? (
                                <tr>
                                    <td colSpan="6" className="px-6 py-16 text-center">
                                        <Loader style={{ width: 24, height: 24, color: '#e2e8f0' }} className="animate-spin mx-auto" />
                                    </td>
                                </tr>
                            ) : paginated.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="px-6 py-16 text-center">
                                        <p className="text-sm font-semibold text-[#737686]">Không tìm thấy hợp đồng nào</p>
                                    </td>
                                </tr>
                            ) : paginated.map(c => (
                                    <tr
                                        key={c.contract_id}
                                        className="hover:bg-[#faf8ff] transition-colors cursor-pointer"
                                        style={{ borderColor: '#e2e8f0' }}
                                        onClick={() => navigate(`/landlord/contracts/${c.contract_id}`)}
                                    >
                                        <td className="px-6 py-4 font-medium" style={{ color: '#003b9e' }}>
                                            #{c.contract_id}
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex flex-col">
                                                <span className="font-bold text-[#0c1a3a]">{c.tenant_name}</span>
                                                <span className="text-[11.5px] text-[#737686]">{c.tenant_email}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-sm" style={{ color: '#0c1a3a' }}>
                                            P.{c.room_number} - {c.building_name}
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-1 text-sm">
                                                <span>{new Date(c.start_date).toLocaleDateString('vi-VN')}</span>
                                                <ArrowRight style={{ width: 14, height: 14, color: '#737686' }} />
                                                <span style={{ color: c.status === 'expired' ? '#dc2626' : '#0c1a3a', fontWeight: c.status === 'expired' ? 500 : 400 }}>
                                                    {new Date(c.end_date).toLocaleDateString('vi-VN')}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <StatusBadge status={c.status} />
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex items-center justify-end gap-2">
                                                {c.status === 'signed_by_tenant' && (
                                                    <>
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); handleLandlordAction(c.contract_id, 'confirm'); }}
                                                            className="px-3 py-1.5 rounded-lg text-[13px] font-bold text-white flex items-center gap-1 shadow-sm transition-all hover:opacity-90"
                                                            style={{ backgroundColor: '#2563eb' }}
                                                        >
                                                            Xác nhận
                                                        </button>
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); handleLandlordAction(c.contract_id, 'reject'); }}
                                                            className="px-3 py-1.5 rounded-lg border text-[13px] font-semibold hover:border-red-500 hover:text-red-600 transition-all"
                                                            style={{ borderColor: '#fecaca', color: '#b91c1c' }}
                                                        >
                                                            Từ chối
                                                        </button>
                                                    </>
                                                )}
                                                {c.status === 'active' && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleLandlordAction(c.contract_id, 'cancel'); }}
                                                        className="px-3 py-1.5 rounded-lg border text-[13px] font-semibold hover:border-red-500 hover:text-red-600 transition-all"
                                                        style={{ borderColor: '#fecaca', color: '#b91c1c' }}
                                                    >
                                                        Hủy hợp đồng
                                                    </button>
                                                )}
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); navigate(`/landlord/contracts/${c.contract_id}`); }}
                                                    className="px-3 py-1.5 rounded-lg border text-[13px] font-semibold hover:border-[#004ac6] hover:text-[#004ac6] transition-all"
                                                    style={{ borderColor: '#e2e8f0', color: '#434655' }}
                                                >
                                                    Xem chi tiết
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <Pagination
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalItems={filtered.length}
                    shownCount={paginated.length}
                    onPageChange={setCurrentPage}
                />
            </div>
            <ContractCreateModal
                open={showCreate}
                onClose={() => setShowCreate(false)}
                onCreated={contractId => { setShowCreate(false); navigate(`/landlord/contracts/${contractId}`); }}
            />
        </div>
    );
};

export default LandlordContracts;
