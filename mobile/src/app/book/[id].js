import { useState } from 'react';
import { Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { Button, Card, Chips, ErrorBox, Field, goBack, Loading, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { openSlots, upcomingDays } from '../../lib/booking';
import { useLoad } from '../../lib/useLoad';

export default function Book() {
    const { id } = useLocalSearchParams();
    const { api } = useAuth();
    // The login response has no phone number, so contact info comes from the profile.
    const profile = useLoad(() => api.request('/users/me'), [api]);
    const days = upcomingDays(new Date(), 14).filter(day => openSlots(day.value, new Date()).length);
    const [date, setDate] = useState(days[0].value);
    const [time, setTime] = useState('');
    const [note, setNote] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);
    const slots = openSlots(date, new Date());
    const me = profile.data;
    const reachable = Boolean(me?.full_name && me?.phone_number);

    const submit = async () => {
        if (!slots.includes(time)) {
            setError('Chọn một giờ hẹn.');
            return;
        }
        setBusy(true);
        setError('');
        try {
            await api.request('/bookings', {
                method: 'POST',
                body: {
                    roomId: Number(id),
                    bookingDate: date,
                    bookingTime: time,
                    leadPersonName: me.full_name,
                    leadPersonPhone: me.phone_number,
                    note: note.trim() || undefined,
                },
            });
            setDone(true);
        } catch (failure) {
            setError(failure.message);
        }
        setBusy(false);
    };

    return (
        <Screen back title="Đặt lịch xem phòng" edges={['top', 'left', 'right', 'bottom']}>
            <ErrorBox message={profile.error} onRetry={profile.reload} />
            {!me ? (profile.error ? null : <Loading />) : done ? (
                <Scroll>
                    <Card>
                        <Text style={styles.sectionTitle}>Đã gửi yêu cầu đặt lịch</Text>
                        <Text style={styles.body}>Chủ nhà sẽ xác nhận lịch hẹn của bạn.</Text>
                    </Card>
                    <Button title="Xem lịch hẹn" onPress={() => router.replace('/bookings')} />
                    <Button title="Quay lại phòng" variant="secondary" onPress={goBack} />
                </Scroll>
            ) : !reachable ? (
                <Scroll>
                    <Card>
                        <Text style={styles.body}>Hãy thêm họ tên và số điện thoại vào hồ sơ để chủ nhà liên hệ được với bạn.</Text>
                    </Card>
                    <Button title="Cập nhật hồ sơ" onPress={() => router.push('/profile')} />
                </Scroll>
            ) : (
                <Scroll>
                    <Text style={styles.label}>Ngày</Text>
                    <Chips options={days} value={date} onChange={value => { setDate(value); setTime(''); }} />
                    <Text style={styles.label}>Giờ</Text>
                    <Chips options={slots.map(slot => ({ value: slot, label: slot }))} value={time} onChange={setTime} />
                    <Field label="Ghi chú (không bắt buộc)" value={note} onChangeText={setNote} multiline />
                    <Text style={styles.muted}>Liên hệ: {me.full_name} · {me.phone_number}</Text>
                    {error ? <Text style={styles.errorText}>{error}</Text> : null}
                    <Button title="Gửi yêu cầu" onPress={submit} busy={busy} />
                </Scroll>
            )}
        </Screen>
    );
}
