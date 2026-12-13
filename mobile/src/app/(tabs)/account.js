import { useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { Button, Card, confirmAction, ErrorBox, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { contractStatus, formatDate } from '../../lib/booking';
import { API_URL } from '../../lib/config';
import { assetUrl } from '../../lib/listings';
import { useLoad } from '../../lib/useLoad';
import { colors } from '../../theme';

const Item = ({ icon, label, onPress }) => (
    <Pressable style={local.item} onPress={onPress} accessibilityRole="button">
        <MaterialIcons name={icon} size={24} color={colors.primary} />
        <Text style={local.itemLabel}>{label}</Text>
        <MaterialIcons name="chevron-right" size={22} color={colors.muted} />
    </Pressable>
);

export default function Account() {
    const { api, user, signOut, updateUser } = useAuth();
    const profile = useLoad(async () => ({
        me: await api.request('/users/me'),
        contracts: await api.request('/contracts/tenant/list'),
    }), [api]);
    const me = profile.data?.me;
    const avatar = assetUrl(me?.avatar_url, API_URL);

    // A guest becomes a tenant once the landlord signs; pick that up without logging in again.
    useEffect(() => {
        if (me?.role && me.role !== user?.role) updateUser({ role: me.role, full_name: me.full_name });
    }, [me?.role]);

    return (
        <Screen title="Cá nhân">
            <ErrorBox message={profile.error} onRetry={profile.reload} />
            <Scroll refreshing={profile.refreshing} onRefresh={profile.refresh}>
                <Card style={{ alignItems: 'center' }}>
                    {avatar
                        ? <Image source={{ uri: avatar }} style={local.avatar} />
                        : <MaterialIcons name="account-circle" size={80} color={colors.muted} />}
                    <Text style={styles.smallHeading}>{me?.full_name || user?.full_name}</Text>
                    <Text style={styles.muted}>{me?.email || user?.email}</Text>
                    <Text style={styles.muted}>{(me?.role || user?.role) === 'tenant' ? 'Người thuê' : 'Khách đang tìm phòng'}</Text>
                    {me?.role === 'tenant' && me.reputation_score != null ? <Text style={styles.muted}>Điểm uy tín: {me.reputation_score}</Text> : null}
                </Card>

                <Card>
                    <Item icon="edit" label="Hồ sơ cá nhân" onPress={() => router.push('/profile')} />
                    <Item icon="notifications-none" label="Thông báo" onPress={() => router.push('/notifications')} />
                </Card>

                {/* A tenant has the Hợp đồng tab; a guest waiting for the landlord to sign finds theirs here. */}
                {user?.role === 'guest' && profile.data?.contracts?.length ? (
                    <Card>
                        <Text style={styles.sectionTitle}>Hợp đồng của tôi</Text>
                        {profile.data.contracts.map(contract => (
                            <Item
                                key={contract.contract_id}
                                icon="description"
                                label={`Phòng ${contract.room_number} · ${contractStatus(contract.status)}${contract.start_date ? ` · từ ${formatDate(contract.start_date)}` : ''}`}
                                onPress={() => router.push(`/contract/${contract.contract_id}`)}
                            />
                        ))}
                    </Card>
                ) : null}

                <Button
                    title="Đăng xuất"
                    variant="danger"
                    icon="logout"
                    onPress={() => confirmAction('Đăng xuất?', 'Bạn sẽ cần đăng nhập lại.', signOut)}
                />
            </Scroll>
        </Screen>
    );
}

const local = StyleSheet.create({
    avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.border },
    item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
    itemLabel: { flex: 1, fontSize: 15, color: colors.text },
});
