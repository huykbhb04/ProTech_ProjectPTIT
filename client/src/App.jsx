import { Link, Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { House, Search, Lock, Receipt, FileText, CalendarCheck, UserPlus, LogIn } from 'lucide-react';

const LockedFeature = ({ icon, label, desc }) => (
  <Link
    to="/login"
    className="card-base relative flex flex-col items-start gap-3 p-5 hover:border-gray-200 hover:shadow-sm transition-all"
  >
    <Lock size={14} className="absolute top-4 right-4 text-gray-300" />
    <div className="w-10 h-10 flex items-center justify-center bg-gray-50 text-gray-400">
      {icon}
    </div>
    <div>
      <p className="text-sm font-bold text-black leading-none mb-1">{label}</p>
      <p className="text-xs text-gray-400">{desc}</p>
    </div>
  </Link>
);

function App() {
  const { user } = useSelector((state) => state.auth);

  // Redirect based on user role
  if (user && user.role === 'admin') {
    return <Navigate to="/admin/dashboard" replace />;
  }

  if (user && user.role === 'landlord') {
    return <Navigate to="/landlord/dashboard" replace />;
  }

  if (user && user.role === 'tenant') {
    return <Navigate to="/tenant/dashboard" replace />;
  }

  if (user && user.role === 'guest') {
    return <Navigate to="/guest/discover" replace />;
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="sticky top-0 z-[60] w-full bg-white border-b border-gray-100 shadow-sm">
        <div className="max-w-[1400px] mx-auto px-4 h-[72px] flex items-center justify-between gap-4">
          <Link to="/" className="flex flex-col items-start min-w-fit shrink-0">
            <span className="text-2xl font-black tracking-tighter uppercase text-indigo-600">PropTech</span>
            <span className="text-[10px] font-bold text-gray-500 uppercase tracking-tight -mt-1 hidden md:block">Nền tảng thuê phòng thông minh</span>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <Link to="/register" className="flex items-center gap-1.5 px-3 py-2 text-gray-800 hover:text-indigo-600 transition-colors">
              <UserPlus size={20} className="text-gray-400" />
              <span className="text-sm font-bold">Đăng ký</span>
            </Link>
            <Link to="/login" className="flex items-center gap-1.5 px-3 py-2 text-gray-800 hover:text-indigo-600 transition-colors">
              <LogIn size={20} className="text-gray-400" />
              <span className="text-sm font-bold">Đăng nhập</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="flex-1 flex flex-col items-center px-4 py-16 md:py-24">
        <div className="w-full max-w-3xl flex flex-col items-center text-center p-10 border-2 border-dashed border-indigo-200 bg-indigo-50/40 rounded-2xl">
          <div className="w-16 h-16 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center mb-6">
            <House size={28} />
          </div>
          <h2 className="text-2xl md:text-3xl font-bold text-black tracking-tight mb-3">Chưa tìm được phòng phù hợp?</h2>
          <p className="text-gray-500 max-w-md mb-8">
            Hãy khám phá hàng ngàn phòng trọ, căn hộ chất lượng đang chờ bạn trên PropTech để bắt đầu hành trình của mình.
          </p>
          <Link to="/guest/discover" className="btn-primary">
            <Search size={15} /> Tìm phòng ngay <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
          <LockedFeature icon={<Receipt size={18} />} label="Hóa đơn" desc="Xem và thanh toán tiền thuê" />
          <LockedFeature icon={<FileText size={18} />} label="Hợp đồng" desc="Quản lý hợp đồng thuê" />
          <LockedFeature icon={<CalendarCheck size={18} />} label="Lịch hẹn" desc="Đặt lịch xem phòng" />
        </div>
      </div>
    </div>
  );
}

export default App;
