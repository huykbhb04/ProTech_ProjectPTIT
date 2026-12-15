import { useState } from 'react';
import { Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { toast } from 'react-hot-toast';
import Modal from './ui/Modal';
import userService from '../services/userService';

const MIN_LENGTH = 8;
const INPUT = 'w-full rounded-lg border bg-white py-2.5 pl-10 pr-11 text-sm text-[#191b23] placeholder:text-[#9aa0b4] focus:outline-none focus:ring-2';

const PasswordField = ({ id, label, value, onChange, autoComplete, error, hint }) => {
    const [visible, setVisible] = useState(false);
    return (
        <div>
            <label htmlFor={id} className="mb-1 block text-xs font-semibold text-[#434655]">{label}</label>
            <div className="relative">
                <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#737686]" />
                <input id={id} type={visible ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
                    autoComplete={autoComplete} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
                    className={`${INPUT} ${error ? 'border-[#ba1a1a] focus:ring-[#ba1a1a]/20' : 'border-[#c3c6d7] focus:border-[#2563eb] focus:ring-[#2563eb]/20'}`} />
                <button type="button" onClick={() => setVisible((v) => !v)} aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`} aria-pressed={visible}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-[#737686] hover:text-[#191b23]">
                    {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
            </div>
            {error ? <p id={`${id}-error`} className="mt-1 text-xs text-[#ba1a1a]">{error}</p> : hint && <p className="mt-1 text-xs text-[#737686]">{hint}</p>}
        </div>
    );
};

// Popup đổi mật khẩu cho người đang đăng nhập.
const ChangePasswordModal = ({ onClose }) => {
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirm, setConfirm] = useState('');
    const [submitted, setSubmitted] = useState(false);
    const [saving, setSaving] = useState(false);
    const [serverError, setServerError] = useState('');

    const errors = {
        current: !current ? 'Nhập mật khẩu hiện tại.' : serverError,
        next: next.length < MIN_LENGTH ? `Mật khẩu mới cần ít nhất ${MIN_LENGTH} ký tự.` : next === current ? 'Mật khẩu mới phải khác mật khẩu hiện tại.' : '',
        confirm: confirm !== next ? 'Mật khẩu nhập lại chưa khớp.' : '',
    };
    const invalid = Object.values(errors).some(Boolean);
    const show = (key) => (submitted ? errors[key] : key === 'current' ? serverError : '');

    const submit = async (e) => {
        e.preventDefault();
        setSubmitted(true);
        setServerError('');
        if (!current || errors.next || errors.confirm) return;
        setSaving(true);
        try {
            await userService.changePassword(current, next);
            toast.success('Đã đổi mật khẩu');
            onClose();
        } catch (err) {
            const message = err.response?.data?.message || 'Không đổi được mật khẩu.';
            // Lỗi về mật khẩu hiện tại hiện ngay dưới ô đó, lỗi khác báo bằng thông báo nổi.
            if (err.response?.status === 400 && /hiện tại/.test(message)) setServerError(message);
            else toast.error(message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal title="Đổi mật khẩu" subtitle="Dùng mật khẩu mạnh, không trùng với mật khẩu ở nơi khác." onClose={onClose} busy={saving}
            footer={(
                <>
                    <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-[#c3c6d7] px-5 py-2.5 text-sm font-semibold text-[#434655] hover:bg-white">Hủy</button>
                    <button type="submit" form="change-password-form" disabled={saving || (submitted && invalid && !serverError)}
                        className="flex items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#004ac6] disabled:cursor-not-allowed disabled:opacity-50">
                        {saving && <Loader2 size={16} className="animate-spin" />} Đổi mật khẩu
                    </button>
                </>
            )}>
            <form id="change-password-form" onSubmit={submit} className="space-y-4" noValidate>
                <PasswordField id="current-password" label="Mật khẩu hiện tại" value={current} onChange={(v) => { setCurrent(v); setServerError(''); }}
                    autoComplete="current-password" error={show('current')} />
                <PasswordField id="new-password" label="Mật khẩu mới" value={next} onChange={setNext} autoComplete="new-password"
                    error={show('next')} hint={`Tối thiểu ${MIN_LENGTH} ký tự.`} />
                <PasswordField id="confirm-password" label="Nhập lại mật khẩu mới" value={confirm} onChange={setConfirm} autoComplete="new-password" error={show('confirm')} />
                <p className="rounded-lg bg-[#f5f8ff] px-3 py-2 text-xs text-[#434655]">
                    Đăng nhập bằng Google và chưa từng đặt mật khẩu? Hãy đăng xuất rồi dùng "Quên mật khẩu" ở trang đăng nhập để tạo mật khẩu.
                </p>
            </form>
        </Modal>
    );
};

export default ChangePasswordModal;
