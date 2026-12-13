import { Tabs } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';

import { useAuth } from '../../context/auth';
import { colors } from '../../theme';

const icon = name => ({ color, size }) => <MaterialIcons name={name} color={color} size={size} />;

export default function TabLayout() {
    const { user } = useAuth();
    const guest = user?.role === 'guest';

    return (
        <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted }}>
            <Tabs.Screen name="index" options={{ title: 'Khám phá', tabBarIcon: icon('search') }} />
            <Tabs.Screen name="saved" options={{ title: 'Đã lưu', tabBarIcon: icon('favorite-border'), href: guest ? undefined : null }} />
            <Tabs.Screen name="bookings" options={{ title: 'Lịch hẹn', tabBarIcon: icon('event') }} />
            <Tabs.Screen name="messages" options={{ title: 'Tin nhắn', tabBarIcon: icon('chat-bubble-outline') }} />
            <Tabs.Screen name="account" options={{ title: 'Tài khoản', tabBarIcon: icon('person-outline') }} />
        </Tabs>
    );
}
