import { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';

// Box for choosing a new password, with its own show/hide button.
const PasswordInput = ({ label, ...props }) => {
    const [visible, setVisible] = useState(false);
    return (
        <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
                {...props}
                type={visible ? 'text' : 'password'}
                aria-label={label}
                autoComplete="new-password"
                required
                placeholder="••••••••"
                className="w-full rounded-xl border border-gray-300 py-3 pl-11 pr-11 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors"
            />
            <button
                type="button"
                onClick={() => setVisible(value => !value)}
                aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`}
                aria-pressed={visible}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-gray-400 hover:text-gray-600"
            >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
        </div>
    );
};

export default PasswordInput;
