import { useState } from 'react';
import { Text } from 'react-native';

import { Button, Field, Screen, Scroll, styles } from '../components/ui';
import { useAuth } from '../context/auth';
import { isEmail, registrationError } from '../lib/validation';

export default function Register() {
    const { api, register } = useAuth();
    const [form, setForm] = useState({ fullName: '', email: '', phoneNumber: '', password: '', otp: '' });
    const [sentTo, setSentTo] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const set = key => value => setForm(current => ({ ...current, [key]: value }));

    const sendCode = async () => {
        if (!isEmail(form.email)) {
            setError('Nhập email hợp lệ để nhận mã.');
            return;
        }
        setBusy('otp');
        setError('');
        try {
            await api.request('/auth/register/otp', { method: 'POST', body: { email: form.email.trim() } });
            setSentTo(form.email.trim());
        } catch (failure) {
            setError(failure.message);
        }
        setBusy('');
    };

    const submit = async () => {
        const problem = registrationError(form);
        if (problem) {
            setError(problem);
            return;
        }
        setBusy('register');
        setError('');
        try {
            await register({
                ...form,
                fullName: form.fullName.trim(),
                email: form.email.trim(),
                otp: form.otp.trim(),
                role: 'guest',
            });
        } catch (failure) {
            setError(failure.message);
            setBusy('');
        }
    };

    return (
        <Screen back title="Đăng ký người thuê" edges={['top', 'left', 'right', 'bottom']}>
            <Scroll>
                <Field label="Họ tên" value={form.fullName} onChangeText={set('fullName')} />
                <Field label="Email" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
                <Button title={sentTo ? 'Gửi lại mã' : 'Gửi mã xác thực'} variant="secondary" onPress={sendCode} busy={busy === 'otp'} />
                {sentTo ? <Text style={styles.muted}>Đã gửi mã tới {sentTo}. Kiểm tra cả thư rác.</Text> : null}
                <Field label="Mã xác thực" value={form.otp} onChangeText={set('otp')} keyboardType="number-pad" />
                <Field label="Số điện thoại" value={form.phoneNumber} onChangeText={set('phoneNumber')} keyboardType="phone-pad" />
                <Field label="Mật khẩu (từ 8 ký tự)" value={form.password} onChangeText={set('password')} secure />
                {error ? <Text style={styles.errorText}>{error}</Text> : null}
                <Button title="Tạo tài khoản" onPress={submit} busy={busy === 'register'} />
            </Scroll>
        </Screen>
    );
}
