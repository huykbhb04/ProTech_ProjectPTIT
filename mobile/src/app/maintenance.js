import { useState } from 'react';
import { Text } from 'react-native';

import { Button, Card, Field, goBack, Screen, Scroll, styles } from '../components/ui';
import { useAuth } from '../context/auth';

export default function Maintenance() {
    const { api } = useAuth();
    const [description, setDescription] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);

    const submit = async () => {
        if (!description.trim()) {
            setError('Hãy mô tả sự cố.');
            return;
        }
        setBusy(true);
        setError('');
        try {
            await api.request('/tenant/maintenance', { method: 'POST', body: { issueDescription: description.trim() } });
            setDone(true);
        } catch (failure) {
            setError(failure.message);
        }
        setBusy(false);
    };

    return (
        <Screen back title="Yêu cầu sửa chữa" edges={['top', 'left', 'right', 'bottom']}>
            <Scroll>
                {done ? (
                    <Card>
                        <Text style={styles.sectionTitle}>Đã gửi yêu cầu</Text>
                        <Text style={styles.body}>Chủ trọ đã nhận được thông báo.</Text>
                        <Button title="Xong" onPress={goBack} />
                    </Card>
                ) : (
                    <>
                        <Field
                            label="Mô tả sự cố"
                            multiline
                            value={description}
                            onChangeText={setDescription}
                            placeholder="Ví dụ: vòi nước phòng tắm bị rò, bóng đèn bị cháy..."
                        />
                        {error ? <Text style={styles.errorText}>{error}</Text> : null}
                        <Button title="Gửi yêu cầu" icon="send" onPress={submit} busy={busy} />
                    </>
                )}
            </Scroll>
        </Screen>
    );
}
