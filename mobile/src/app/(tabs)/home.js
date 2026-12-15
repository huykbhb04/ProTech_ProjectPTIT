import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';

import HeaderActions from '../../components/HeaderActions';
import { Button, Card, Empty, ErrorBox, Loading, Row, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { formatMoney } from '../../lib/booking';
import { localDate } from '../../lib/tenant';
import { useLoad } from '../../lib/useLoad';
import { colors } from '../../theme';

const Action = ({ icon, label, note, path }) => (
    <Pressable style={local.action} onPress={() => router.push(path)} accessibilityRole="button">
        <MaterialIcons name={icon} size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
            <Text style={local.actionLabel}>{label}</Text>
            <Text style={styles.muted}>{note}</Text>
        </View>
        <MaterialIcons name="chevron-right" size={22} color={colors.muted} />
    </Pressable>
);

export default function MyRoom() {
    const { api, user } = useAuth();
    const loaded = useLoad(async () => ({
        room: await api.request('/tenant/my-room'),
        bills: await api.request('/bills/tenant/summary'),
    }), [api]);
    const room = loaded.data?.room;
    const contract = room?.contract;
    const unpaid = loaded.data?.bills?.unpaidCount || 0;
    const open = room?.openMaintenanceCount || 0;

    return (
        <Screen
            title="Tổng quan"
            subtitle={`Xin chào, ${user?.full_name || ''}`}
            right={<HeaderActions />}
        >
            <ErrorBox message={loaded.error} onRetry={loaded.reload} />
            {!room ? (loaded.error ? null : <Loading />) : (
                <Scroll refreshing={loaded.refreshing} onRefresh={loaded.refresh}>
                    {!room.hasContract ? (
                        <>
                            <Empty>Bạn chưa có phòng đang thuê.</Empty>
                            <Button title="Tìm phòng" icon="search" onPress={() => router.push('/discover')} />
                        </>
                    ) : (
                        <>
                            <Card>
                                <Text style={styles.heading}>Phòng {room.room_number}</Text>
                                <Text style={styles.muted}>{room.building_name} · {room.address_full}</Text>
                                <Row label="Giá thuê" value={`${formatMoney(contract?.monthly_price)}/tháng`} />
                                <Row label="Tiền cọc" value={formatMoney(contract?.deposit_amount)} />
                                <Row label="Diện tích" value={`${Number(room.area)} m²`} />
                                <Row label="Thời hạn" value={`${localDate(contract?.start_date)} – ${localDate(contract?.end_date)}`} />
                                {contract?.contract_id ? (
                                    <Button title="Xem hợp đồng" variant="secondary" icon="description" onPress={() => router.push('/my-contract')} />
                                ) : null}
                            </Card>

                            <Card>
                                <Action icon="receipt-long" label="Thanh toán hóa đơn" path="/bills"
                                    note={unpaid ? `${unpaid} hóa đơn chưa thanh toán` : 'Không có hóa đơn mới'} />
                                <Action icon="build" label="Yêu cầu sửa chữa" path="/maintenance"
                                    note={open ? `${open} yêu cầu đang xử lý` : 'Gửi yêu cầu mới'} />
                                <Action icon="event" label="Lịch hẹn" note="Xem lịch sắp tới" path="/bookings" />
                            </Card>

                            {room.utility_configs?.length ? (
                                <Card>
                                    <Text style={styles.sectionTitle}>Biểu phí dịch vụ</Text>
                                    {room.utility_configs.map(item => (
                                        <Row key={item.config_id} label={item.type === 'service' ? `${item.name} (mỗi người/tháng)` : item.name} value={formatMoney(item.price)} />
                                    ))}
                                </Card>
                            ) : null}
                        </>
                    )}
                </Scroll>
            )}
        </Screen>
    );
}

const local = StyleSheet.create({
    action: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
    actionLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
});
