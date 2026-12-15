import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Package, Star, Plus, Pencil, Trash2, Power, Save, X, Loader, Settings, CreditCard, TriangleAlert } from 'lucide-react';
import { toast } from 'react-hot-toast';
import adminService from '../../services/adminService';
import AdminPageHeader from '../../components/admin/AdminPageHeader';
import Modal from '../../components/ui/Modal';

const formatCurrency = (amount) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(amount || 0));

const FIELD = 'w-full rounded-lg border border-[#c3c6d7] bg-white px-3.5 py-2.5 text-sm text-[#191b23] placeholder:text-[#9aa0b4] focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20';
const CELL_FIELD = 'rounded-lg border border-[#c3c6d7] px-3 py-2 text-sm focus:border-[#2563eb] focus:outline-none';
const LABEL = 'mb-1 block text-xs font-semibold text-[#434655]';
const TH = 'px-6 py-3 text-xs font-semibold text-[#434655]';
const ICON_BTN = 'rounded-lg border border-[#c3c6d7] p-2 text-[#434655] hover:bg-[#eff4ff] hover:text-[#2563eb]';
const PRIMARY_BTN = 'flex items-center gap-2 rounded-lg bg-[#2563eb] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6]';
const GHOST_BTN = 'rounded-lg border border-[#c3c6d7] px-5 py-2.5 text-sm font-semibold text-[#434655] hover:bg-white';

const PROVIDERS = [
    { value: 'vietqr', label: 'Chuyển khoản QR (SePay)' },
    { value: 'vnpay', label: 'VNPay' },
    { value: 'momo', label: 'Ví MoMo' },
];
const providerLabel = (value) => PROVIDERS.find((p) => p.value === value)?.label || value;

const Card = ({ title, subtitle, children }) => (
    <section className="rounded-2xl border border-[#c3c6d7] bg-white">
        <div className="border-b border-[#c3c6d7] px-6 py-4">
            <h3 className="text-lg font-bold text-[#191b23]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-sm text-[#434655]">{subtitle}</p>}
        </div>
        {children}
    </section>
);

const StatusPill = ({ active, onClick }) => (
    <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-[#c3c6d7] bg-[#f3f3fe] text-[#737686]'}`}
    >
        <Power size={12} />{active ? 'Đang bật' : 'Đã tắt'}
    </button>
);

const RowActions = ({ editing, onSave, onCancel, onEdit, onDelete }) => (
    <div className="flex justify-end gap-2">
        {editing ? (
            <>
                <button onClick={onSave} aria-label="Lưu" className="rounded-lg bg-[#2563eb] p-2 text-white hover:bg-[#004ac6]"><Save size={18} /></button>
                <button onClick={onCancel} aria-label="Hủy" className={ICON_BTN}><X size={18} /></button>
            </>
        ) : (
            <>
                <button onClick={onEdit} aria-label="Sửa" className={ICON_BTN}><Pencil size={18} /></button>
                <button onClick={onDelete} aria-label="Xóa" className={ICON_BTN}><Trash2 size={18} /></button>
            </>
        )}
    </div>
);

const ConfigCard = ({ id, title, subtitle, label, unit, type = 'text', value, onChange, onSave, saveLabel }) => (
    <Card title={title} subtitle={subtitle}>
        <div className="space-y-4 p-6">
            <div>
                <label htmlFor={id} className={LABEL}>{label}</label>
                <div className="flex">
                    <input id={id} value={value} onChange={onChange} type={type} className={`${FIELD} rounded-r-none`} />
                    <span className="flex items-center rounded-r-lg border border-l-0 border-[#c3c6d7] bg-[#eff4ff] px-4 font-semibold text-[#434655]">{unit}</span>
                </div>
            </div>
            <button onClick={onSave} className={PRIMARY_BTN}><Save className="h-4 w-4" /> {saveLabel}</button>
        </div>
    </Card>
);

const EMPTY_METHOD = { provider: 'vietqr', name: '', description: '', sort_order: 0, is_active: true };

const MonetizationSettings = () => {
    const { token } = useSelector((state) => state.auth);
    const [activeTab, setActiveTab] = useState('packages');
    const [packages, setPackages] = useState([]);
    const [services, setServices] = useState([]);
    const [methods, setMethods] = useState([]);
    const [systemConfigs, setSystemConfigs] = useState({});
    const [loading, setLoading] = useState(true);
    const [editingId, setEditingId] = useState(null);
    const [editForm, setEditForm] = useState({});
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [createForm, setCreateForm] = useState({});
    const [methodForm, setMethodForm] = useState(null); // null = đóng; có method_id = đang sửa
    const [methodSaving, setMethodSaving] = useState(false);

    const fetchData = async () => {
        try {
            const [pkgs, svcs, configs, pms] = await Promise.all([
                adminService.getAllPackages(token),
                adminService.getAllPremiumServices(token),
                adminService.getSystemConfigs(token),
                adminService.getPaymentMethods(token),
            ]);
            setPackages(Array.isArray(pkgs) ? pkgs : []);
            setServices(Array.isArray(svcs) ? svcs : []);
            setMethods(Array.isArray(pms) ? pms : []);
            setSystemConfigs(configs || {});
        } catch (error) {
            console.error(error);
            toast.error('Không thể tải dữ liệu cấu hình.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchData(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const stats = useMemo(() => ({ packageCount: packages.length, serviceCount: services.length, methodCount: methods.length }), [packages, services, methods]);

    // Chạy một thao tác, báo kết quả, rồi tải lại dữ liệu.
    const run = async (action, okMessage, errorMessage, after) => {
        try {
            await action();
            if (okMessage) toast.success(okMessage);
            after?.();
            await fetchData();
            return true;
        } catch (e) {
            toast.error(e.response?.data?.message || errorMessage);
            return false;
        }
    };

    const closeCreate = () => { setShowCreateModal(false); setCreateForm({}); };
    const stopEditing = () => { setEditingId(null); setEditForm({}); };

    const handleCreate = () => (activeTab === 'packages'
        ? run(() => adminService.createPackage(createForm, token), 'Đã tạo gói tin', 'Lỗi tạo gói tin', closeCreate)
        : run(() => adminService.createPremiumService(createForm, token), 'Đã tạo dịch vụ', 'Lỗi tạo dịch vụ', closeCreate));
    const handleSavePackage = () => run(() => adminService.updatePackage(editingId, editForm, token), 'Đã cập nhật gói tin', 'Lỗi cập nhật gói tin', stopEditing);
    const handleSaveService = () => run(() => adminService.updatePremiumService(editingId, editForm, token), 'Đã cập nhật dịch vụ', 'Lỗi cập nhật dịch vụ', stopEditing);
    const handleTogglePackage = (id) => run(() => adminService.togglePackageStatus(id, token), null, 'Lỗi cập nhật trạng thái gói');
    const handleToggleService = (id) => run(() => adminService.toggleServiceStatus(id, token), null, 'Lỗi cập nhật trạng thái dịch vụ');
    const handleDeletePackage = (id) => window.confirm('Bạn có chắc muốn xóa gói tin này?') && run(() => adminService.deletePackage(id, token), null, 'Lỗi xóa gói tin');
    const handleDeleteService = (id) => window.confirm('Bạn có chắc muốn xóa dịch vụ này?') && run(() => adminService.deleteService(id, token), null, 'Lỗi xóa dịch vụ');
    const handleUpdateConfig = (key, value) => run(() => adminService.updateSystemConfig({ key, value }, token), 'Cập nhật cấu hình thành công!', 'Lỗi cập nhật cấu hình!');

    const handleToggleMethod = (id) => run(() => adminService.togglePaymentMethod(id, token), null, 'Không đổi được trạng thái');
    const handleDeleteMethod = (method) => window.confirm(`Xóa phương thức "${method.name}"? Chủ trọ sẽ không còn thấy phương thức này khi nạp tiền.`)
        && run(() => adminService.deletePaymentMethod(method.method_id, token), 'Đã xóa phương thức thanh toán', 'Không xóa được phương thức thanh toán');

    const handleSubmitMethod = async (e) => {
        e.preventDefault();
        setMethodSaving(true);
        const isEdit = Boolean(methodForm.method_id);
        await run(
            () => (isEdit ? adminService.updatePaymentMethod(methodForm.method_id, methodForm, token) : adminService.createPaymentMethod(methodForm, token)),
            isEdit ? 'Đã cập nhật phương thức thanh toán' : 'Đã thêm phương thức thanh toán',
            'Không lưu được phương thức thanh toán',
            () => setMethodForm(null),
        );
        setMethodSaving(false);
    };

    const setConfig = (key) => (e) => setSystemConfigs((prev) => ({ ...prev, [key]: e.target.value }));
    const editField = (key, parse = (v) => v) => (e) => setEditForm({ ...editForm, [key]: parse(e.target.value) });

    if (loading) return <div className="flex min-h-[400px] items-center justify-center"><Loader size={24} className="animate-spin text-[#2563eb]" /></div>;

    const tabs = [
        { id: 'packages', label: `Gói tin (${stats.packageCount})`, icon: Package },
        { id: 'services', label: `Dịch vụ VIP (${stats.serviceCount})`, icon: Star },
        { id: 'methods', label: `Phương thức thanh toán (${stats.methodCount})`, icon: CreditCard },
        { id: 'system', label: 'Cài đặt chung', icon: Settings },
    ];

    const openAdd = () => {
        if (activeTab === 'methods') setMethodForm({ ...EMPTY_METHOD, sort_order: methods.length + 1 });
        else { setShowCreateModal(true); setCreateForm({}); }
    };
    const addButton = activeTab === 'system' ? null : (
        <button onClick={openAdd} className={PRIMARY_BTN}><Plus size={16} /> Thêm mới</button>
    );

    return (
        <div>
            <AdminPageHeader eyebrow="Tài chính" title="Cài đặt tiền tệ" description="Quản lý gói tin, dịch vụ VIP, phương thức thanh toán của chủ trọ và cấu hình hệ thống." action={addButton} />

            <div className="mb-5 flex flex-wrap gap-2" role="tablist">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    return (
                        <button
                            key={tab.id}
                            role="tab"
                            aria-selected={activeTab === tab.id}
                            onClick={() => { setActiveTab(tab.id); stopEditing(); }}
                            className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${activeTab === tab.id ? 'border-[#2563eb] bg-[#2563eb] text-white' : 'border-[#c3c6d7] bg-white text-[#434655] hover:bg-[#eff4ff]'}`}
                        >
                            <Icon size={16} /> {tab.label}
                        </button>
                    );
                })}
            </div>

            {activeTab === 'packages' && (
                <Card title="Danh sách gói tin" subtitle="Thiết lập giá, thời hạn và trạng thái hoạt động">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-[#faf8ff]"><tr><th className={TH}>Tên gói</th><th className={TH}>Thời hạn</th><th className={TH}>Giá</th><th className={TH}>Mô tả</th><th className={`${TH} text-center`}>Trạng thái</th><th className={`${TH} text-right`}>Thao tác</th></tr></thead>
                            <tbody className="divide-y divide-[#e7e7f3]">
                                {packages.map((pkg) => {
                                    const editing = editingId === pkg.package_id;
                                    return (
                                        <tr key={pkg.package_id} className="hover:bg-[#faf8ff]">
                                            <td className="px-6 py-4">{editing ? <input value={editForm.name || ''} onChange={editField('name')} className={`${CELL_FIELD} w-full`} /> : <span className="font-semibold text-[#191b23]">{pkg.name}</span>}</td>
                                            <td className="px-6 py-4">{editing ? <input type="number" value={editForm.duration_days || 0} onChange={editField('duration_days', Number)} className={`${CELL_FIELD} w-24`} /> : <span className="text-[#434655]">{pkg.duration_days} ngày</span>}</td>
                                            <td className="px-6 py-4">{editing ? <input type="number" value={editForm.price || 0} onChange={editField('price', Number)} className={`${CELL_FIELD} w-32`} /> : <span className="font-semibold text-[#2563eb]">{formatCurrency(pkg.price)}</span>}</td>
                                            <td className="px-6 py-4">{editing ? <input value={editForm.description || ''} onChange={editField('description')} className={`${CELL_FIELD} w-full`} /> : <span className="text-sm text-[#434655]">{pkg.description}</span>}</td>
                                            <td className="px-6 py-4 text-center"><StatusPill active={Boolean(pkg.is_active)} onClick={() => handleTogglePackage(pkg.package_id)} /></td>
                                            <td className="px-6 py-4">
                                                <RowActions editing={editing} onSave={handleSavePackage} onCancel={stopEditing} onEdit={() => { setEditingId(pkg.package_id); setEditForm(pkg); }} onDelete={() => handleDeletePackage(pkg.package_id)} />
                                            </td>
                                        </tr>
                                    );
                                })}
                                {packages.length === 0 && <tr><td colSpan={6} className="px-6 py-10 text-center text-sm text-[#737686]">Chưa có gói tin nào.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}

            {activeTab === 'services' && (
                <Card title="Dịch vụ VIP" subtitle="Giá mỗi ngày tính cho banner và đẩy tin — đây là giá chủ trọ thực sự phải trả">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-[#faf8ff]"><tr><th className={TH}>Tên dịch vụ</th><th className={TH}>Loại badge</th><th className={TH}>Giá / ngày</th><th className={TH}>Mô tả</th><th className={`${TH} text-center`}>Trạng thái</th><th className={`${TH} text-right`}>Thao tác</th></tr></thead>
                            <tbody className="divide-y divide-[#e7e7f3]">
                                {services.map((svc) => {
                                    const editing = editingId === svc.service_id;
                                    return (
                                        <tr key={svc.service_id} className="hover:bg-[#faf8ff]">
                                            <td className="px-6 py-4">{editing ? <input value={editForm.name || ''} onChange={editField('name')} className={`${CELL_FIELD} w-full`} /> : <span className="font-semibold text-[#191b23]">{svc.name}</span>}</td>
                                            <td className="px-6 py-4">{editing ? <input value={editForm.badge_type || ''} onChange={editField('badge_type')} className={`${CELL_FIELD} w-32`} /> : <span className="text-[#434655]">{svc.badge_type}</span>}</td>
                                            <td className="px-6 py-4">{editing ? <input type="number" value={editForm.price_per_day || 0} onChange={editField('price_per_day', Number)} className={`${CELL_FIELD} w-32`} /> : <span className="font-semibold text-[#2563eb]">{formatCurrency(svc.price_per_day)}</span>}</td>
                                            <td className="px-6 py-4">{editing ? <input value={editForm.description || ''} onChange={editField('description')} className={`${CELL_FIELD} w-full`} /> : <span className="text-sm text-[#434655]">{svc.description}</span>}</td>
                                            <td className="px-6 py-4 text-center"><StatusPill active={Boolean(svc.is_active)} onClick={() => handleToggleService(svc.service_id)} /></td>
                                            <td className="px-6 py-4">
                                                <RowActions editing={editing} onSave={handleSaveService} onCancel={stopEditing} onEdit={() => { setEditingId(svc.service_id); setEditForm(svc); }} onDelete={() => handleDeleteService(svc.service_id)} />
                                            </td>
                                        </tr>
                                    );
                                })}
                                {services.length === 0 && <tr><td colSpan={6} className="px-6 py-10 text-center text-sm text-[#737686]">Chưa có dịch vụ nào.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}

            {activeTab === 'methods' && (
                <Card title="Phương thức thanh toán của chủ trọ" subtitle="Chủ trọ trả tiền cho hệ thống (nạp ví) bằng các phương thức đang bật dưới đây">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-[#faf8ff]"><tr><th className={`${TH} whitespace-nowrap`}>Tên hiển thị</th><th className={TH}>Cổng thanh toán</th><th className={TH}>Mô tả</th><th className={`${TH} text-center`}>Thứ tự</th><th className={`${TH} text-center`}>Trạng thái</th><th className={`${TH} text-right`}>Thao tác</th></tr></thead>
                            <tbody className="divide-y divide-[#e7e7f3]">
                                {methods.map((method) => (
                                    <tr key={method.method_id} className="hover:bg-[#faf8ff]">
                                        <td className="px-6 py-4 font-semibold text-[#191b23]">{method.name}</td>
                                        <td className="px-6 py-4">
                                            <p className="text-sm text-[#434655]">{providerLabel(method.provider)}</p>
                                            {!method.configured && (
                                                <p className="mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700" title="Thiếu khóa cấu hình trên máy chủ nên chủ trọ chưa thấy phương thức này.">
                                                    <TriangleAlert size={12} /> Chưa cấu hình cổng
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 text-sm text-[#434655]">{method.description || '—'}</td>
                                        <td className="px-6 py-4 text-center text-sm text-[#434655]">{method.sort_order}</td>
                                        <td className="px-6 py-4 text-center"><StatusPill active={method.is_active} onClick={() => handleToggleMethod(method.method_id)} /></td>
                                        <td className="px-6 py-4">
                                            <div className="flex justify-end gap-2">
                                                <button onClick={() => setMethodForm({ ...method })} aria-label={`Sửa ${method.name}`} className={ICON_BTN}><Pencil size={18} /></button>
                                                <button onClick={() => handleDeleteMethod(method)} aria-label={`Xóa ${method.name}`} className={ICON_BTN}><Trash2 size={18} /></button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {methods.length === 0 && <tr><td colSpan={6} className="px-6 py-10 text-center text-sm text-[#737686]">Chưa có phương thức nào. Chủ trọ sẽ không nạp được tiền cho đến khi bạn thêm và bật ít nhất một phương thức.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}

            {activeTab === 'system' && (
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                    <ConfigCard
                        id="cfg-currency" title="Tiền tệ mặc định" subtitle="Thiết lập đơn vị tiền tệ và ký hiệu hiển thị"
                        label="Mã tiền tệ" unit="₫" value={systemConfigs.currency_code || 'VND'} onChange={setConfig('currency_code')}
                        onSave={() => handleUpdateConfig('currency_code', systemConfigs.currency_code || 'VND')} saveLabel="Lưu thay đổi"
                    />
                    <ConfigCard
                        id="cfg-notice" title="Tự động gia hạn" subtitle="Thông báo trước khi gói tin hết hạn"
                        label="Ngày thông báo" unit="Ngày" type="number" value={systemConfigs.renewal_notice_days || 3} onChange={setConfig('renewal_notice_days')}
                        onSave={() => handleUpdateConfig('renewal_notice_days', Number(systemConfigs.renewal_notice_days || 3))} saveLabel="Cập nhật"
                    />
                    <ConfigCard
                        id="cfg-renewal" title="Giá gia hạn tin thường" subtitle="Áp dụng khi chủ trọ gia hạn tin mà không mua gói hay dịch vụ VIP"
                        label="Giá mỗi ngày" unit="₫/ngày" type="number" value={systemConfigs.standard_renewal_price_per_day || 10000} onChange={setConfig('standard_renewal_price_per_day')}
                        onSave={() => handleUpdateConfig('standard_renewal_price_per_day', Number(systemConfigs.standard_renewal_price_per_day || 10000))} saveLabel="Cập nhật"
                    />
                </div>
            )}

            {showCreateModal && (
                <Modal
                    title={activeTab === 'packages' ? 'Thêm gói tin' : 'Thêm dịch vụ VIP'}
                    onClose={closeCreate}
                    footer={(
                        <>
                            <button type="button" onClick={closeCreate} className={GHOST_BTN}>Hủy</button>
                            <button type="button" onClick={handleCreate} className="rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6]">Lưu</button>
                        </>
                    )}
                >
                    <div className="space-y-4">
                        <div><label htmlFor="new-name" className={LABEL}>Tên</label><input id="new-name" value={createForm.name || ''} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} className={FIELD} /></div>
                        <div><label htmlFor="new-desc" className={LABEL}>Mô tả</label><input id="new-desc" value={createForm.description || ''} onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} className={FIELD} /></div>
                        {activeTab === 'packages' ? (
                            <>
                                <div><label htmlFor="new-days" className={LABEL}>Thời hạn (ngày)</label><input id="new-days" type="number" value={createForm.duration_days || ''} onChange={(e) => setCreateForm({ ...createForm, duration_days: Number(e.target.value) })} className={FIELD} /></div>
                                <div><label htmlFor="new-price" className={LABEL}>Giá (₫)</label><input id="new-price" type="number" value={createForm.price || ''} onChange={(e) => setCreateForm({ ...createForm, price: Number(e.target.value) })} className={FIELD} /></div>
                            </>
                        ) : (
                            <>
                                <div><label htmlFor="new-badge" className={LABEL}>Mã loại badge</label><input id="new-badge" value={createForm.badge_type || ''} onChange={(e) => setCreateForm({ ...createForm, badge_type: e.target.value })} placeholder="vd: featured, top_rank" className={FIELD} /></div>
                                <div><label htmlFor="new-ppd" className={LABEL}>Giá / ngày (₫)</label><input id="new-ppd" type="number" value={createForm.price_per_day || ''} onChange={(e) => setCreateForm({ ...createForm, price_per_day: Number(e.target.value) })} className={FIELD} /></div>
                            </>
                        )}
                    </div>
                </Modal>
            )}

            {methodForm && (
                <Modal
                    title={methodForm.method_id ? 'Sửa phương thức thanh toán' : 'Thêm phương thức thanh toán'}
                    subtitle="Hiển thị cho chủ trọ khi nạp tiền vào ví"
                    onClose={() => setMethodForm(null)}
                    busy={methodSaving}
                    footer={(
                        <>
                            <button type="button" onClick={() => setMethodForm(null)} disabled={methodSaving} className={GHOST_BTN}>Hủy</button>
                            <button type="submit" form="method-form" disabled={methodSaving} className="flex items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6] disabled:opacity-60">
                                {methodSaving && <Loader className="animate-spin" size={16} />} Lưu
                            </button>
                        </>
                    )}
                >
                    <form id="method-form" onSubmit={handleSubmitMethod} className="space-y-4">
                        <div>
                            <label htmlFor="pm-provider" className={LABEL}>Cổng thanh toán</label>
                            <select id="pm-provider" className={FIELD} value={methodForm.provider} onChange={(e) => setMethodForm({ ...methodForm, provider: e.target.value })}>
                                {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                            </select>
                            <p className="mt-1 text-xs text-[#737686]">Hệ thống chỉ xử lý được các cổng đã tích hợp sẵn.</p>
                        </div>
                        <div><label htmlFor="pm-name" className={LABEL}>Tên hiển thị</label><input id="pm-name" required maxLength={100} className={FIELD} value={methodForm.name} onChange={(e) => setMethodForm({ ...methodForm, name: e.target.value })} /></div>
                        <div><label htmlFor="pm-desc" className={LABEL}>Mô tả ngắn</label><input id="pm-desc" maxLength={255} className={FIELD} value={methodForm.description || ''} onChange={(e) => setMethodForm({ ...methodForm, description: e.target.value })} /></div>
                        <div className="grid grid-cols-2 gap-4">
                            <div><label htmlFor="pm-order" className={LABEL}>Thứ tự hiển thị</label><input id="pm-order" type="number" className={FIELD} value={methodForm.sort_order} onChange={(e) => setMethodForm({ ...methodForm, sort_order: e.target.value })} /></div>
                            <label className="mt-6 flex items-center gap-2 text-sm font-semibold text-[#191b23]">
                                <input type="checkbox" checked={Boolean(methodForm.is_active)} onChange={(e) => setMethodForm({ ...methodForm, is_active: e.target.checked })} className="h-4 w-4 accent-[#2563eb]" /> Đang bật
                            </label>
                        </div>
                    </form>
                </Modal>
            )}
        </div>
    );
};

export default MonetizationSettings;
