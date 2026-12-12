// Guest (chưa ký hợp đồng) và Tenant (đã có hợp đồng active) dùng chung một số
// trang (Tin nhắn, Hồ sơ, Lịch hẹn, Ký hợp đồng...) nhưng ở hai namespace URL
// riêng (/guest/* và /tenant/*) để không còn route nào vừa thuộc guest vừa
// thuộc tenant một cách mập mờ. Dùng helper này thay vì hardcode "/tenant" ở
// những chỗ dùng chung cho cả hai role.
export const getRoleBasePath = (role) => (role === 'tenant' ? '/tenant' : '/guest');
