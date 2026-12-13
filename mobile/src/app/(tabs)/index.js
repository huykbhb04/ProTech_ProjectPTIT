import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';

import RoomCard from '../../components/RoomCard';
import { Chips, Empty, ErrorBox, Field, Loading, Screen } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { filterListings, searchListings } from '../../lib/listings';
import { useLoad } from '../../lib/useLoad';
import { useSaved } from '../../lib/useSaved';
import { colors } from '../../theme';

const PRICES = [
    { value: 0, label: 'Mọi giá' },
    { value: 2000000, label: '≤ 2tr' },
    { value: 3000000, label: '≤ 3tr' },
    { value: 5000000, label: '≤ 5tr' },
];
const AREAS = [
    { value: 'all', label: 'Mọi diện tích' },
    { value: 'small', label: '< 20m²' },
    { value: 'medium', label: '20–30m²' },
    { value: 'large', label: '> 30m²' },
];

export default function Discover() {
    const { api, user } = useAuth();
    const saved = useSaved();
    const rooms = useLoad(() => api.request('/listings/active'), [api]);
    const [query, setQuery] = useState('');
    const [maxPrice, setMaxPrice] = useState(0);
    const [area, setArea] = useState('all');
    const [actionError, setActionError] = useState('');

    const shown = rooms.data ? filterListings(searchListings(rooms.data, query), { maxPrice, area }) : [];
    const toggle = async listingId => {
        try {
            await saved.toggle(listingId);
            setActionError('');
        } catch (failure) {
            setActionError(failure.message);
        }
    };

    return (
        <Screen
            title="Tìm phòng"
            subtitle={`Xin chào, ${user?.full_name || ''}`}
            right={(
                <Pressable onPress={() => router.push('/notifications')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Thông báo">
                    <MaterialIcons name="notifications-none" size={26} color={colors.text} />
                </Pressable>
            )}
        >
            <ErrorBox message={rooms.error} onRetry={rooms.reload} />
            <ErrorBox message={actionError} />
            {rooms.data === null ? (rooms.error ? null : <Loading />) : (
                <FlatList
                    data={shown}
                    keyExtractor={room => String(room.listing_id)}
                    renderItem={({ item }) => (
                        <RoomCard
                            room={item}
                            saved={saved.isSaved(item.listing_id)}
                            onToggleSave={saved.enabled ? toggle : undefined}
                        />
                    )}
                    contentContainerStyle={styles.list}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={<RefreshControl refreshing={rooms.refreshing} onRefresh={rooms.refresh} tintColor={colors.primary} />}
                    ListHeaderComponent={(
                        <View style={{ gap: 10 }}>
                            <Field value={query} onChangeText={setQuery} placeholder="Tìm theo tên, khu trọ, địa chỉ" />
                            <Chips options={PRICES} value={maxPrice} onChange={setMaxPrice} />
                            <Chips options={AREAS} value={area} onChange={setArea} />
                        </View>
                    )}
                    ListEmptyComponent={<Empty>Không có phòng nào phù hợp.</Empty>}
                />
            )}
        </Screen>
    );
}

const styles = StyleSheet.create({
    list: { padding: 16, paddingTop: 4, paddingBottom: 32, gap: 14 },
});
