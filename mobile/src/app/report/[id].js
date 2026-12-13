import { useState } from 'react';
import { Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { Button, Card, Chips, Field, goBack, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';

const REASONS = [
    { value: 'fraud', label: 'Có dấu hiệu lừa đảo' },
    { value: 'duplicate', label: 'Tin trùng lặp' },
    { value: 'no_contact', label: 'Không liên hệ được' },
    { value: 'fake_info', label: 'Thông tin sai thực tế' },
    { value: 'other', label: 'Lý do khác' },
];

export default function Report() {
    const { id } = useLocalSearchParams();
    const { api, user } = useAuth();
    const [reason, setReason] = useState('');
    const [name, setName] = useState(user?.full_name || '');
    const [phone, setPhone] = useState('');
    const [description, setDescription] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);

    const submit = async () => {
        if (!reason || !name.trim() || !phone.trim()) {
            setError('Chọn lý do và điền họ tên, số điện thoại.');
            return;
        }
        setBusy(true);
        setError('');
        try {
            await api.request(`/reports/listings/${id}/report`, {
                method: 'POST',
                body: { reporterName: name.trim(), reporterPhone: phone.trim(), reason, description: description.trim() },
            });
            setDone(true);
        } catch (failure) {
            setError(failure.message);
        }
        setBusy(false);
    };

    return (
        <Screen back title="Báo cáo tin đăng" edges={['top', 'left', 'right', 'bottom']}>
            <Scroll>
                {done ? (
                    <>
                        <Card><Text style={styles.body}>Đã gửi báo cáo. Cảm ơn bạn.</Text></Card>
                        <Button title="Quay lại" onPress={goBack} />
                    </>
                ) : (
                    <>
                        <Chips options={REASONS} value={reason} onChange={setReason} />
                        <Field label="Họ tên" value={name} onChangeText={setName} />
                        <Field label="Số điện thoại" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
                        <Field label="Mô tả thêm" value={description} onChangeText={setDescription} multiline />
                        {error ? <Text style={styles.errorText}>{error}</Text> : null}
                        <Button title="Gửi báo cáo" onPress={submit} busy={busy} />
                    </>
                )}
            </Scroll>
        </Screen>
    );
}
