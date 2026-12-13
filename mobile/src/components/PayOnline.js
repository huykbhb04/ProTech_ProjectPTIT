import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';

import { useAuth } from '../context/auth';
import { formatMoney } from '../lib/booking';
import { checkoutSource, METHODS, paymentResult } from '../lib/payment';
import { colors } from '../theme';
import Checkout from './Checkout';
import { Button, Card, Chips, styles } from './ui';

export default function PayOnline({ billIds, total, onDone }) {
    const { api } = useAuth();
    const [method, setMethod] = useState('vietqr');
    const [source, setSource] = useState(null);
    const [result, setResult] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const start = async () => {
        setBusy(true);
        setError('');
        setResult('');
        try {
            const next = checkoutSource(await api.request('/bill-payments/create', { method: 'POST', body: { method, bill_ids: billIds } }));
            if (!next) throw new Error('Không tạo được yêu cầu thanh toán.');
            setSource(next);
        } catch (failure) {
            setError(failure.message);
        }
        setBusy(false);
    };

    // Also reloads when the tenant just closes the page: they may have paid already.
    const finish = async outcome => {
        setSource(null);
        if (outcome) setResult(outcome);
        await onDone();
    };

    const onUrl = url => {
        const outcome = paymentResult(url);
        if (outcome) finish(outcome);
        return Boolean(outcome);
    };

    return (
        <>
            {result ? (
                <Card>
                    <Text style={styles.sectionTitle}>{result === 'success' ? 'Đã thanh toán' : 'Thanh toán chưa hoàn tất'}</Text>
                    <Text style={styles.body}>
                        {result === 'success' ? 'Cổng thanh toán đã xác nhận.' : 'Hóa đơn chưa được trả. Bạn có thể thử lại.'}
                    </Text>
                </Card>
            ) : null}

            {billIds.length ? (
                <Card>
                    <Text style={styles.sectionTitle}>Thanh toán online</Text>
                    <Chips options={METHODS} value={method} onChange={setMethod} />
                    {error ? <Text style={styles.errorText}>{error}</Text> : null}
                    <Button title={`Thanh toán ${formatMoney(total)}`} icon="qr-code-2" busy={busy} onPress={start} />
                </Card>
            ) : null}

            <Modal visible={Boolean(source)} animationType="slide" onRequestClose={() => finish()}>
                <SafeAreaView style={styles.screen}>
                    <View style={styles.header}>
                        <Pressable onPress={() => finish()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Đóng trang thanh toán">
                            <MaterialIcons name="close" size={24} color={colors.text} />
                        </Pressable>
                        <Text style={styles.smallHeading}>Thanh toán</Text>
                    </View>
                    {source ? <Checkout source={source} onUrl={onUrl} /> : null}
                </SafeAreaView>
            </Modal>
        </>
    );
}
