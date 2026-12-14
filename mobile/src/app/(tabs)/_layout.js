import { useEffect } from 'react';
import { router, Tabs } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';

import { useAuth } from '../../context/auth';
import { TAB_NAMES, tabsFor } from '../../lib/roles';
import { colors } from '../../theme';

const icon = name => ({ color, size }) => <MaterialIcons name={name} color={color} size={size} />;

const TABS = {
    home: { title: 'Tổng quan', icon: 'home' },
    'my-contract': { title: 'Hợp đồng', icon: 'description' },
    bills: { title: 'Hóa đơn', icon: 'receipt-long' },
    discover: { title: 'Tìm phòng', icon: 'search' },
    bookings: { title: 'Lịch hẹn', icon: 'event' },
    roommates: { title: 'Tìm bạn', icon: 'group' },
    messages: { title: 'Tin nhắn', icon: 'chat-bubble-outline' },
    saved: { title: 'Đã lưu', icon: 'favorite-border' },
    account: { title: 'Cá nhân', icon: 'person-outline' },
};

export default function TabLayout() {
    const { api, user, updateUser } = useAuth();
    const menu = tabsFor(user?.role);
    // The menu shows screens in the order they are declared; the rest stay reachable but hidden.
    const names = [...menu, ...TAB_NAMES.filter(name => !menu.includes(name))];

    // A guest becomes a tenant once the landlord signs; the saved session does not know yet.
    useEffect(() => {
        api.request('/users/me')
            .then(me => {
                if (!me?.role || me.role === user?.role) return;
                updateUser({ role: me.role, full_name: me.full_name });
                router.replace('/');
            })
            .catch(() => {});
    }, []);

    return (
        <Tabs backBehavior="history" screenOptions={{
            headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
            // Without its own height the label is squeezed and the bottom of the letters is cut off.
            tabBarLabelStyle: { fontSize: 10, lineHeight: 13, flexShrink: 0 },
        }}>
            <Tabs.Screen name="index" options={{ href: null }} />
            {names.map(name => (
                <Tabs.Screen
                    key={name}
                    name={name}
                    options={{
                        title: name === 'discover' && user?.role === 'tenant' ? 'Trang chủ' : TABS[name].title,
                        tabBarIcon: icon(TABS[name].icon),
                        href: menu.includes(name) ? undefined : null,
                    }}
                />
            ))}
        </Tabs>
    );
}
