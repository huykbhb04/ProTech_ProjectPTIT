// Guest (chưa ký hợp đồng) và Tenant (đã có hợp đồng active) dùng chung một số
// trang (Tin nhắn, Hồ sơ, Lịch hẹn, Ký hợp đồng...) nhưng ở hai namespace URL
// riêng (/guest/* và /tenant/*) để không còn route nào vừa thuộc guest vừa
// thuộc tenant một cách mập mờ. Dùng helper này thay vì hardcode "/tenant" ở
// những chỗ dùng chung cho cả hai role.
export const getRoleBasePath = (role) => (role === 'tenant' ? '/tenant' : '/guest');

// Finding roommates as a visitor/guest belongs to people still looking for a room.
// A visitor sees them too and is asked to sign in.
export const isRoomSeeker = (user) => !user || user.role === 'guest';

// A tenant who is about to move out looks for the next room, so tenants keep a saved list too.
export const canSaveListings = (user) => !user || user.role === 'guest' || user.role === 'tenant';
