import { Linking, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import PayCash from '../../components/PayCash';
import PayOnline from '../../components/PayOnline';
import { Button, Card, ErrorBox, Loading, Row, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { formatMoney } from '../../lib/booking';
import { billLines, billStatus, isPayable, localDate } from '../../lib/tenant';
import { useLoad } from '../../lib/useLoad';

export default function Bill() {
    const { id } = useLocalSearchParams();
    const { api } = useAuth();
    const loaded = useLoad(() => api.request(`/bills/${id}`), [api, id]);
    const bill = loaded.data;
    const status = bill && billStatus(bill.status);

    return (
        <Screen back title={bill ? `Hóa đơn tháng ${bill.month}/${bill.year}` : 'Hóa đơn'} edges={['top', 'left', 'right', 'bottom']}>
            <ErrorBox message={loaded.error} onRetry={loaded.reload} />
            {!bill ? (loaded.error ? null : <Loading />) : (
                <Scroll refreshing={loaded.refreshing} onRefresh={loaded.refresh}>
                    <Card>
                        <Text style={[styles.sectionTitle, { color: status.color }]}>{status.label}</Text>
                        <Row label="Mã" value={bill.bill_code} />
                        <Row label="Hạn trả" value={localDate(bill.due_date)} />
                        {bill.status === 'paid' ? <Row label="Đã trả ngày" value={localDate(bill.paid_at)} /> : null}
                    </Card>

                    <Card>
                        {billLines(bill).map(line => (
                            <View key={line.name}>
                                <Row label={line.name} value={formatMoney(line.amount)} />
                                <Text style={styles.muted}>{line.detail}</Text>
                            </View>
                        ))}
                        {Number(bill.discount) > 0 ? <Row label="Giảm giá" value={`-${formatMoney(bill.discount)}`} /> : null}
                        <Row label="Tổng cộng" value={formatMoney(bill.total_amount)} />
                    </Card>

                    <PayOnline
                        billIds={isPayable(bill.status) ? [bill.bill_id] : []}
                        total={bill.total_amount}
                        onDone={loaded.reload}
                    />

                    <PayCash
                        billIds={isPayable(bill.status) ? [bill.bill_id] : []}
                        total={bill.total_amount}
                        landlords={[{ name: bill.landlord_name, phone: bill.landlord_phone }]}
                        onSent={loaded.reload}
                    />

                    {bill.landlord_phone ? (
                        <Button title={`Hỏi chủ trọ ${bill.landlord_phone}`} variant="secondary" icon="phone" onPress={() => Linking.openURL(`tel:${bill.landlord_phone}`)} />
                    ) : null}
                </Scroll>
            )}
        </Screen>
    );
}
