import { useEffect, useState } from 'react';
import { Image, Text } from 'react-native';

import { Button, Card, ErrorBox, Field, Loading, Screen, Scroll, styles } from '../components/ui';
import { useAuth } from '../context/auth';
import { API_URL } from '../lib/config';
import { parseViDate, toViDate } from '../lib/forms';
import { assetUrl } from '../lib/listings';
import { imagePart, pickImage } from '../lib/pickImage';
import { useLoad } from '../lib/useLoad';
import { isPhone } from '../lib/validation';

export default function Profile() {
    const { api, updateUser } = useAuth();
    const profile = useLoad(() => api.request('/users/me'), [api]);
    const me = profile.data;
    const [form, setForm] = useState(null);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const set = key => value => setForm(current => ({ ...current, [key]: value }));

    // Fill the form once; later reloads must not wipe what is being typed.
    useEffect(() => {
        if (me && !form) {
            setForm({
                full_name: me.full_name || '',
                phone_number: me.phone_number || '',
                address: me.address || '',
                date_of_birth: toViDate(me.date_of_birth),
            });
        }
    }, [me]);

    const run = async (key, action, success) => {
        setBusy(key);
        setError('');
        setMessage('');
        try {
            await action();
            setMessage(success);
            await profile.reload();
        } catch (failure) {
            setError(failure.message);
        }
        setBusy('');
    };

    const save = () => {
        if (!form.full_name.trim()) return setError('Nhập họ tên.');
        if (form.phone_number && !isPhone(form.phone_number)) return setError('Số điện thoại không hợp lệ (VD: 0912345678).');
        const dob = parseViDate(form.date_of_birth);
        if (form.date_of_birth && !dob) return setError('Ngày sinh nhập theo dạng ngày/tháng/năm.');
        return run('save', async () => {
            await api.request('/users/profile', {
                method: 'PUT',
                body: {
                    full_name: form.full_name.trim(),
                    phone_number: form.phone_number.trim(),
                    address: form.address.trim(),
                    ...(dob ? { date_of_birth: dob } : {}),
                },
            });
            updateUser({ full_name: form.full_name.trim() });
        }, 'Đã lưu hồ sơ.');
    };

    const upload = async (key, path, field, success) => {
        const asset = await pickImage();
        if (!asset) return;
        run(key, async () => {
            const body = new FormData();
            body.append(field, imagePart(asset));
            await api.request(path, { method: 'POST', body });
        }, success);
    };

    const avatar = assetUrl(me?.avatar_url, API_URL);
    const verification = me?.is_verified
        ? 'Đã xác thực'
        : me?.verification_status === 'pending' ? 'Đang chờ quản trị viên duyệt' : 'Chưa xác thực';

    return (
        <Screen back title="Hồ sơ cá nhân" edges={['top', 'left', 'right', 'bottom']}>
            <ErrorBox message={profile.error} onRetry={profile.reload} />
            {!form ? (profile.error ? null : <Loading />) : (
                <Scroll>
                    {avatar ? <Image source={{ uri: avatar }} style={{ width: 96, height: 96, borderRadius: 48, alignSelf: 'center' }} /> : null}
                    <Button title="Đổi ảnh đại diện" variant="secondary" busy={busy === 'avatar'}
                        onPress={() => upload('avatar', '/users/avatar', 'avatar', 'Đã đổi ảnh đại diện.')} />
                    <Field label="Họ tên" value={form.full_name} onChangeText={set('full_name')} />
                    <Field label="Số điện thoại" value={form.phone_number} onChangeText={set('phone_number')} keyboardType="phone-pad" />
                    <Field label="Ngày sinh (ngày/tháng/năm)" value={form.date_of_birth} onChangeText={set('date_of_birth')} placeholder="05/01/2003" />
                    <Field label="Địa chỉ" value={form.address} onChangeText={set('address')} />
                    {error ? <Text style={styles.errorText}>{error}</Text> : null}
                    {message ? <Text style={styles.link}>{message}</Text> : null}
                    <Button title="Lưu hồ sơ" onPress={save} busy={busy === 'save'} />
                    <Card>
                        <Text style={styles.sectionTitle}>Xác thực danh tính</Text>
                        <Text style={styles.body}>{verification}</Text>
                        {me?.is_verified ? null : (
                            <Button title="Gửi ảnh CCCD" variant="secondary" busy={busy === 'verify'}
                                onPress={() => upload('verify', '/users/verify-id', 'idCardImage', 'Đã gửi ảnh, chờ duyệt.')} />
                        )}
                    </Card>
                </Scroll>
            )}
        </Screen>
    );
}
