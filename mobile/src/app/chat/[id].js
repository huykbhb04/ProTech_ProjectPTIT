import { useRef, useState } from 'react';
import {
    ActivityIndicator, FlatList, Image, Linking, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { Empty, ErrorBox, Loading, Screen } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { formatTime, newClientId, parseRichText, roomIdFromLink } from '../../lib/chat';
import { imagePart, pickImage } from '../../lib/pickImage';
import { useChatEvents } from '../../lib/useChatEvents';
import { useLoad } from '../../lib/useLoad';
import { colors } from '../../theme';

const openLink = link => {
    const roomId = roomIdFromLink(link);
    if (roomId) router.push(`/room/${roomId}`);
    else if (/^https?:/.test(link)) Linking.openURL(link);
};

function Bubble({ message, mine }) {
    return (
        <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
            {message.kind === 'image' && message.attachment_url ? (
                <Pressable onPress={() => Linking.openURL(message.attachment_url)} accessibilityRole="imagebutton">
                    <Image source={{ uri: message.attachment_url }} style={styles.photo} />
                </Pressable>
            ) : message.kind === 'file' && message.attachment_url ? (
                <Text style={[styles.text, mine && styles.mineText, styles.underline]} onPress={() => Linking.openURL(message.attachment_url)}>
                    📎 {message.attachment_name || message.body}
                </Text>
            ) : (
                <Text style={[styles.text, mine && styles.mineText]} selectable>
                    {parseRichText(message.body).map((part, index) => (
                        <Text
                            key={index}
                            style={[part.bold && { fontWeight: '700' }, part.link && styles.underline,
                                part.link && !mine && { color: colors.primary }]}
                            onPress={part.link ? () => openLink(part.link) : undefined}
                        >
                            {part.text}
                        </Text>
                    ))}
                </Text>
            )}
            <Text style={[styles.time, mine && { color: '#dbe6ff' }]}>{formatTime(message.created_at)}</Text>
        </View>
    );
}

export default function Chat() {
    const { id, title, ai } = useLocalSearchParams();
    const { api, user } = useAuth();
    const me = Number(user?.user_id ?? user?.id);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [sendError, setSendError] = useState('');
    // Reused when the same text is retried, so the server does not store it twice.
    const pending = useRef(null);

    const messages = useLoad(async () => {
        const rows = await api.request(`/chat/conversations/${id}/messages`);
        const last = rows[rows.length - 1];
        if (last) {
            api.request(`/chat/conversations/${id}/read`, { method: 'PUT', body: { messageId: last.message_id } }).catch(() => {});
        }
        return rows;
    }, [api, id]);

    useChatEvents(message => {
        if (!message || Number(message.conversation_id) === Number(id)) messages.reload();
    });

    const run = async action => {
        setSending(true);
        setSendError('');
        try {
            await action();
            await messages.reload();
        } catch (failure) {
            setSendError(failure.message);
        }
        setSending(false);
    };

    const send = () => {
        const body = draft.trim();
        if (!body || sending) return;
        if (pending.current?.body !== body) pending.current = { body, clientMessageId: newClientId() };
        run(async () => {
            const path = ai ? '/chat/conversations/ai/messages' : `/chat/conversations/${id}/messages`;
            await api.request(path, { method: 'POST', body: pending.current });
            pending.current = null;
            setDraft('');
        });
    };

    const sendPhoto = async () => {
        const asset = await pickImage();
        if (!asset) return;
        run(async () => {
            const form = new FormData();
            form.append('file', imagePart(asset));
            form.append('clientMessageId', newClientId());
            await api.request(`/chat/conversations/${id}/attachments`, { method: 'POST', body: form });
        });
    };

    return (
        <Screen back title={title || 'Trò chuyện'} edges={['top', 'left', 'right', 'bottom']}>
            <ErrorBox message={messages.error} onRetry={messages.reload} />
            {messages.data === null ? <View style={{ flex: 1 }}>{messages.error ? null : <Loading />}</View> : messages.data.length === 0 ? (
                <View style={{ flex: 1 }}>
                    <Empty>{ai ? 'Hỏi ví dụ: “Tìm phòng dưới 3 triệu ở Hà Đông”.' : 'Gửi tin nhắn đầu tiên.'}</Empty>
                </View>
            ) : (
                // Inverted so the newest message sits at the bottom without manual scrolling.
                <FlatList
                    inverted
                    data={[...messages.data].reverse()}
                    keyExtractor={item => String(item.message_id)}
                    renderItem={({ item }) => <Bubble message={item} mine={Number(item.sender_id) === me} />}
                    contentContainerStyle={{ padding: 12, gap: 8 }}
                />
            )}
            {sending && ai ? <Text style={styles.typing}>Trợ lý đang trả lời…</Text> : null}
            <ErrorBox message={sendError} />
            <View style={styles.composer}>
                {ai ? null : (
                    <Pressable onPress={sendPhoto} disabled={sending} hitSlop={8} accessibilityRole="button" accessibilityLabel="Gửi ảnh">
                        <MaterialIcons name="image" size={26} color={colors.primary} />
                    </Pressable>
                )}
                <TextInput
                    style={styles.input}
                    value={draft}
                    onChangeText={setDraft}
                    placeholder="Nhập tin nhắn"
                    placeholderTextColor={colors.muted}
                    accessibilityLabel="Nhập tin nhắn"
                    multiline
                />
                <Pressable onPress={send} disabled={sending || !draft.trim()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Gửi">
                    {sending
                        ? <ActivityIndicator color={colors.primary} />
                        : <MaterialIcons name="send" size={26} color={draft.trim() ? colors.primary : colors.muted} />}
                </Pressable>
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    bubble: { maxWidth: '82%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
    mine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
    theirs: { alignSelf: 'flex-start', backgroundColor: colors.card },
    text: { fontSize: 15, color: colors.text, lineHeight: 21 },
    mineText: { color: '#fff' },
    underline: { textDecorationLine: 'underline' },
    photo: { width: 200, height: 200, borderRadius: 10 },
    time: { fontSize: 11, color: colors.muted, marginTop: 3, alignSelf: 'flex-end' },
    typing: { paddingHorizontal: 16, color: colors.muted, fontSize: 13 },
    composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 10, backgroundColor: colors.card },
    input: {
        flex: 1, maxHeight: 110, minHeight: 40, borderWidth: 1, borderColor: colors.border, borderRadius: 20,
        paddingHorizontal: 14, paddingVertical: 9, fontSize: 15, color: colors.text,
    },
});
