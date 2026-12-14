import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useAuth } from '../context/auth';
import { useLoad } from '../lib/useLoad';
import { colors } from '../theme';

const Icon = ({ name, label, path, badge }) => (
    <Pressable onPress={() => router.push(path)} hitSlop={8} accessibilityRole="button" accessibilityLabel={label}>
        <MaterialIcons name={name} size={26} color={colors.text} />
        {badge > 0 ? <Text style={local.badge}>{badge > 99 ? '99+' : badge}</Text> : null}
    </Pressable>
);

// The website keeps a tenant's appointments and messages in the top bar; a guest has them in the menu.
export default function HeaderActions() {
    const { api, user } = useAuth();
    const tenant = user?.role === 'tenant';
    const { data: unread } = useLoad(async () => (tenant
        ? (await api.request('/chat/conversations')).reduce((sum, item) => sum + Number(item.unread_count || 0), 0)
        : 0), [api, tenant]);

    return (
        <View style={local.row}>
            {tenant ? <Icon name="event" label="Lịch hẹn" path="/bookings" /> : null}
            {tenant ? <Icon name="chat-bubble-outline" label="Tin nhắn" path="/messages" badge={unread} /> : null}
            <Icon name="notifications-none" label="Thông báo" path="/notifications" />
        </View>
    );
}

const local = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    badge: {
        position: 'absolute', top: -6, right: -8, minWidth: 18, borderRadius: 9, paddingHorizontal: 4, overflow: 'hidden',
        backgroundColor: colors.danger, color: '#fff', fontSize: 11, fontWeight: '700', textAlign: 'center',
    },
});
