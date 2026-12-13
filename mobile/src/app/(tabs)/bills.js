import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import HeaderActions from '../../components/HeaderActions';
import PayCash from '../../components/PayCash';
import PayOnline from '../../components/PayOnline';
import { Card, Empty, ErrorBox, Loading, Row, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { formatMoney } from '../../lib/booking';
import { billStatus, localDate } from '../../lib/tenant';
import { useLoad } from '../../lib/useLoad';

export default function Bills() {
    const { api } = useAuth();
    const loaded = useLoad(async () => ({
        list: await api.request('/bills/tenant/list'),
        summary: await api.request('/bills/tenant/summary'),
    }), [api]);
    const { list, summary } = loaded.data || {};

    return (
        <Screen title="Hóa đơn" right={<HeaderActions />}>
            <ErrorBox message={loaded.error} onRetry={loaded.reload} />
            {!list ? (loaded.error ? null : <Loading />) : (
                <Scroll refreshing={loaded.refreshing} onRefresh={loaded.refresh}>
                    <Card>
                        <Row label="Còn phải trả" value={formatMoney(summary.currentDebt)} />
                        <Row label="Chờ chủ trọ duyệt" value={formatMoney(summary.pendingApprovalTotal)} />
                        <Row label="Đã thanh toán" value={formatMoney(summary.totalPaid)} />
                    </Card>

                    <PayOnline billIds={summary.payableBillIds} total={summary.payableTotal} onDone={loaded.reload} />

                    <PayCash
                        billIds={summary.payableBillIds}
                        total={summary.payableTotal}
                        landlords={summary.payableLandlords}
                        onSent={loaded.reload}
                    />

                    {list.length === 0 ? <Empty>Chưa có hóa đơn nào.</Empty> : null}
                    {list.map(bill => {
                        const status = billStatus(bill.status);
                        return (
                            <Pressable key={bill.bill_id} onPress={() => router.push(`/bill/${bill.bill_id}`)} accessibilityRole="button">
                                <Card>
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                        <Text style={styles.sectionTitle}>Tháng {bill.month}/{bill.year}</Text>
                                        <Text style={{ color: status.color, fontWeight: '700' }}>{status.label}</Text>
                                    </View>
                                    <Row label={`Phòng ${bill.room_number}`} value={formatMoney(bill.total_amount)} />
                                    <Text style={styles.muted}>Hạn trả {localDate(bill.due_date)}</Text>
                                </Card>
                            </Pressable>
                        );
                    })}
                </Scroll>
            )}
        </Screen>
    );
}
