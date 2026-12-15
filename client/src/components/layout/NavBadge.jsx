// Huy hiệu số việc cần xử lý cạnh mục trên thanh bên.
const NavBadge = ({ count }) => {
    const total = Number(count || 0);
    if (total <= 0) return null;
    return (
        <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold leading-4" style={{ backgroundColor: '#2563eb', color: '#ffffff' }}>
            {total > 99 ? '99+' : total}
            <span className="sr-only"> việc cần xử lý</span>
        </span>
    );
};

export default NavBadge;
