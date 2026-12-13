import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';

import { Button, Card, confirmAction, Empty, ErrorBox, Loading, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { bookingStatus, canCancel, canMakeContract, formatDate } from '../../lib/booking';
import { useLoad } from '../../lib/useLoad';

export default function Bookings() {
    const { api, user } = useAuth();
    const tenant = user?.role === 'tenant';
    const list = useLoad(() => api.request('/bookings/tenant'), [api]);
    const [busy, setBusy] = useState(null);
    const [actionError, setActionError] = useState('');

    const run = async (id, action) => {
        setBusy(id);
        setActionError('');
        try {
            await action();
        } catch (failure) {
            setActionError(failure.message);
        }
        setBusy(null);
    };

    const cancel = booking => confirmAction('Hủy lịch hẹn?', 'Chủ nhà sẽ được báo là bạn đã hủy.', () =>
        run(booking.booking_id, async () => {
            await api.request(`/bookings/${booking.booking_id}/cancel`, { method: 'PUT' });
            await list.reload();
        }));

    // Safe to press twice: the server returns the existing contract for this booking.
    const contract = booking => run(booking.booking_id, async () => {
        const { contractId } = await api.request('/contracts/create', { method: 'POST', body: { bookingId: booking.booking_id } });
        router.push(`/contract/${contractId}?bookingId=${booking.booking_id}`);
    });

    return (
        <Screen back={tenant} title="Lịch xem phòng">
            <ErrorBox message={list.error} onRetry={list.reload} />
            <ErrorBox message={actionError} />
            {list.data === null ? (list.error ? null : <Loading />) : (
                <Scroll refreshing={list.refreshing} onRefresh={list.refresh}>
                    {list.data.length === 0 ? <Empty>Bạn chưa đặt lịch xem phòng nào.</Empty> : null}
                    {list.data.map(booking => {
                        const status = bookingStatus(booking.status);
                        return (
                            <Card key={booking.booking_id}>
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                                    <Text style={[styles.sectionTitle, { flex: 1, marginBottom: 0 }]}>
                                        Phòng {booking.room_number} · {booking.building_name}
                                    </Text>
                                    <Text style={{ color: status.color, fontWeight: '700', fontSize: 13 }}>{status.label}</Text>
                                </View>
                                <Text style={styles.body}>
                                    {String(booking.booking_time || '').slice(0, 5)} ngày {formatDate(booking.booking_date)}
                                </Text>
                                <Text style={styles.muted}>{booking.location_detail}</Text>
                                <Text style={styles.muted}>Chủ nhà: {booking.landlord_name}</Text>
                                {canCancel(booking.status) ? (
                                    <Button title="Hủy lịch" variant="danger" onPress={() => cancel(booking)} busy={busy === booking.booking_id} />
                                ) : null}
                                {canMakeContract(booking.status) ? (
                                    <Button title="Làm hợp đồng" onPress={() => contract(booking)} busy={busy === booking.booking_id} />
                                ) : null}
                            </Card>
                        );
                    })}
                </Scroll>
            )}
        </Screen>
    );
}
