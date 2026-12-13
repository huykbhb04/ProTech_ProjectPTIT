import { useState } from 'react';
import { Linking, Text } from 'react-native';

import { useAuth } from '../context/auth';
import { formatMoney } from '../lib/booking';
import { Button, Card, confirmAction, styles } from './ui';

// Cash is handed over in person, so the bills wait for the landlord to confirm.
export default function PayCash({ billIds, total, landlords, onSent }) {
    const { api } = useAuth();
    const [busy, setBusy] = useState(false);
    const [sent, setSent] = useState(null);
    const [error, setError] = useState('');

    const send = async () => {
        setBusy(true);
        setError('');
        try {
            await api.request('/bills/tenant/pay-cash', { method: 'PUT', body: { bill_ids: billIds } });
            setSent({ total, landlords });
            await onSent();
        } catch (failure) {
            setError(failure.message);
        }
        setBusy(false);
    };

    if (sent) {
        return (
            <Card>
                <Text style={styles.sectionTitle}>Đang chờ chủ trọ duyệt</Text>
                <Text style={styles.body}>Bạn đã chọn trả {formatMoney(sent.total)} bằng tiền mặt. Hãy gọi chủ trọ để hẹn đưa tiền.</Text>
                {sent.landlords.map(landlord => (landlord.phone ? (
                    <Button key={landlord.phone} title={`Gọi ${landlord.name} ${landlord.phone}`} icon="phone" onPress={() => Linking.openURL(`tel:${landlord.phone}`)} />
                ) : (
                    <Text key={landlord.name} style={styles.muted}>{landlord.name} chưa có số điện thoại, hãy nhắn tin trong mục Tin nhắn.</Text>
                )))}
            </Card>
        );
    }

    if (!billIds.length) return null;

    return (
        <>
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            <Button
                title={`Trả ${formatMoney(total)} bằng tiền mặt`}
                icon="payments"
                variant="secondary"
                busy={busy}
                onPress={() => confirmAction('Trả tiền mặt?', 'Hóa đơn sẽ chờ chủ trọ duyệt sau khi bạn đưa tiền.', send)}
            />
        </>
    );
}
