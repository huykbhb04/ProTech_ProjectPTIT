import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { Card, Empty, ErrorBox, Loading, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { formatTime } from '../../lib/chat';
import { useChatEvents } from '../../lib/useChatEvents';
import { useLoad } from '../../lib/useLoad';
import { colors } from '../../theme';

export default function Messages() {
    const { api, user } = useAuth();
    const tenant = user?.role === 'tenant';
    const list = useLoad(() => api.request('/chat/conversations'), [api]);
    const [actionError, setActionError] = useState('');
    useChatEvents(() => list.reload());

    const openAssistant = async () => {
        try {
            const { conversationId } = await api.request('/chat/conversations/ai');
            setActionError('');
            router.push(`/chat/${conversationId}?ai=1&title=${encodeURIComponent('Trợ lý PropTech')}`);
        } catch (failure) {
            setActionError(failure.message);
        }
    };

    const direct = (list.data || []).filter(item => item.kind !== 'ai');

    return (
        <Screen back={tenant} title="Tin nhắn">
            <ErrorBox message={list.error} onRetry={list.reload} />
            <ErrorBox message={actionError} />
            <Scroll refreshing={list.refreshing} onRefresh={list.refresh}>
                <Pressable onPress={openAssistant} accessibilityRole="button">
                    <Card style={local.row}>
                        <MaterialIcons name="auto-awesome" size={28} color={colors.primary} />
                        <View style={{ flex: 1 }}>
                            <Text style={local.name}>Trợ lý PropTech</Text>
                            <Text style={styles.muted}>Hỏi AI để tìm phòng phù hợp</Text>
                        </View>
                    </Card>
                </Pressable>
                {list.data === null && !list.error ? <Loading /> : null}
                {list.data && direct.length === 0
                    ? <Empty>Chưa có cuộc trò chuyện nào. {tenant ? 'Vào tab Hợp đồng và bấm “Nhắn tin cho chủ trọ”.' : 'Mở một phòng và bấm “Nhắn tin cho chủ nhà”.'}</Empty>
                    : null}
                {direct.map(item => (
                    <Pressable
                        key={item.conversation_id}
                        onPress={() => router.push(`/chat/${item.conversation_id}?title=${encodeURIComponent(item.other_name || 'Trò chuyện')}`)}
                        accessibilityRole="button"
                    >
                        <Card style={local.row}>
                            <MaterialIcons name="account-circle" size={40} color={colors.muted} />
                            <View style={{ flex: 1 }}>
                                <Text style={local.name} numberOfLines={1}>{item.other_name}</Text>
                                {item.room_number ? (
                                    <Text style={styles.muted} numberOfLines={1}>Phòng {item.room_number} · {item.building_name}</Text>
                                ) : null}
                                <Text style={[styles.muted, item.unread_count > 0 && local.unread]} numberOfLines={1}>
                                    {item.last_message_preview || 'Chưa có tin nhắn'}
                                </Text>
                            </View>
                            <View style={{ alignItems: 'flex-end', gap: 6 }}>
                                <Text style={styles.muted}>{formatTime(item.last_message_at)}</Text>
                                {item.unread_count > 0 ? <Text style={local.badge}>{item.unread_count}</Text> : null}
                            </View>
                        </Card>
                    </Pressable>
                ))}
            </Scroll>
        </Screen>
    );
}

const local = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    name: { fontSize: 15, fontWeight: '700', color: colors.text },
    unread: { color: colors.text, fontWeight: '700' },
    badge: {
        backgroundColor: colors.danger, color: '#fff', fontSize: 12, fontWeight: '700', minWidth: 20,
        textAlign: 'center', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden',
    },
});
