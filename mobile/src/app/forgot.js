import { useState } from 'react';
import { Text } from 'react-native';

import { Button, Card, Field, goBack, Screen, Scroll, styles } from '../components/ui';
import { useAuth } from '../context/auth';
import { isEmail, MIN_PASSWORD_LENGTH } from '../lib/validation';

export default function Forgot() {
    const { api } = useAuth();
    const [email, setEmail] = useState('');
    const [otp, setOtp] = useState('');
    const [password, setPassword] = useState('');
    const [step, setStep] = useState('email');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const send = async (path, body, next) => {
        setBusy(true);
        setError('');
        try {
            await api.request(path, { method: 'POST', body });
            setStep(next);
        } catch (failure) {
            setError(failure.message);
        }
        setBusy(false);
    };

    const requestCode = () => (isEmail(email)
        ? send('/auth/forgot-password', { email: email.trim() }, 'reset')
        : setError('Email không hợp lệ.'));

    const reset = () => {
        if (!otp.trim() || password.length < MIN_PASSWORD_LENGTH) {
            setError(`Nhập mã xác thực và mật khẩu mới từ ${MIN_PASSWORD_LENGTH} ký tự.`);
            return;
        }
        send('/auth/reset-password', { email: email.trim(), otp: otp.trim(), newPassword: password }, 'done');
    };

    return (
        <Screen back title="Quên mật khẩu" edges={['top', 'left', 'right', 'bottom']}>
            <Scroll>
                {step === 'done' ? (
                    <>
                        <Card><Text style={styles.body}>Đã đặt lại mật khẩu. Hãy đăng nhập lại.</Text></Card>
                        <Button title="Về đăng nhập" onPress={goBack} />
                    </>
                ) : (
                    <>
                        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" editable={step === 'email'} />
                        {step === 'reset' ? (
                            <>
                                <Text style={styles.muted}>Mã xác thực đã được gửi tới email của bạn.</Text>
                                <Field label="Mã xác thực" value={otp} onChangeText={setOtp} keyboardType="number-pad" />
                                <Field label="Mật khẩu mới" value={password} onChangeText={setPassword} secure />
                            </>
                        ) : null}
                        {error ? <Text style={styles.errorText}>{error}</Text> : null}
                        {step === 'email'
                            ? <Button title="Gửi mã xác thực" onPress={requestCode} busy={busy} />
                            : <Button title="Đặt lại mật khẩu" onPress={reset} busy={busy} />}
                    </>
                )}
            </Scroll>
        </Screen>
    );
}
