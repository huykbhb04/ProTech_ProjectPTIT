// Tiêu đề trang quản trị: cùng kiểu với các trang chủ trọ (nhãn nhóm nhỏ + tiêu đề 24px).
const AdminPageHeader = ({ eyebrow, title, description, action }) => (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
            {eyebrow && <p className="admin-eyebrow mb-1 text-[11.5px] font-semibold text-[#737686]">{eyebrow}</p>}
            <h1 className="text-[24px] font-semibold leading-8 text-[#191b23]">{title}</h1>
            {description && <p className="mt-1 text-sm text-[#434655]">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
    </div>
);

export default AdminPageHeader;
