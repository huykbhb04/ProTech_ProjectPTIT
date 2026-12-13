import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { Button, Card, Empty, ErrorBox, Loading, Screen, Scroll, styles } from '../components/ui';
import { useAuth } from '../context/auth';
import { formatTime } from '../lib/chat';
import { useLoad } from '../lib/useLoad';
import { colors } from '../theme';

export default function Notifications() {
    const { api } = useAuth();
    const list = useLoad(() => api.request('/notifications'), [api]);
    const [actionError, setActionError] = useState('');
    const unread = (list.data || []).some(item => !item.is_read);

    const mark = async path => {
        try {
            await api.request(path, { method: 'PUT' });
            setActionError('');
            await list.reload();
        } catch (failure) {
            setActionError(failure.message);
        }
    };

    return (
        <Screen back title="Thông báo" edges={['top', 'left', 'right', 'bottom']}>
            <ErrorBox message={list.error} onRetry={list.reload} />
            <ErrorBox message={actionError} />
            {list.data === null ? (list.error ? null : <Loading />) : (
                <Scroll refreshing={list.refreshing} onRefresh={list.refresh}>
                    {unread ? <Button title="Đánh dấu đã đọc tất cả" variant="secondary" onPress={() => mark('/notifications/read-all')} /> : null}
                    {list.data.length === 0 ? <Empty>Chưa có thông báo.</Empty> : null}
                    {list.data.map(item => (
                        <Pressable
                            key={item.noti_id}
                            onPress={() => { if (!item.is_read) mark(`/notifications/${item.noti_id}/read`); }}
                            accessibilityRole="button"
                        >
                            <Card style={!item.is_read && { borderLeftWidth: 4, borderLeftColor: colors.primary }}>
                                <Text style={styles.sectionTitle}>{item.title}</Text>
                                <Text style={styles.body}>{item.body}</Text>
                                <Text style={styles.muted}>{formatTime(item.created_at)}</Text>
                            </Card>
                        </Pressable>
                    ))}
                </Scroll>
            )}
        </Screen>
    );
}
