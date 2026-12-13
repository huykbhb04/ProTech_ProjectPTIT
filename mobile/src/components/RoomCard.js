import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { API_URL } from '../lib/config';
import { assetUrl, formatPrice } from '../lib/listings';
import { colors } from '../theme';

export default function RoomCard({ room, saved, onToggleSave }) {
    const cover = assetUrl(room.images?.[0], API_URL);
    const premium = room.premium_until && new Date(room.premium_until.replace(' ', 'T')) > new Date();
    const address = room.address || room.building_address;

    return (
        <View style={styles.card}>
            <Pressable onPress={() => router.push(`/room/${room.room_id}`)} accessibilityRole="link" accessibilityLabel={room.title}>
                {cover
                    ? <Image source={{ uri: cover }} style={styles.cover} />
                    : <View style={[styles.cover, styles.noCover]}><MaterialIcons name="image" size={40} color={colors.muted} /></View>}
                {premium ? <Text style={styles.badge}>Tin nổi bật</Text> : null}
                <View style={styles.body}>
                    <Text style={styles.price}>
                        {formatPrice(room.rent_price)}
                        <Text style={styles.unit}>/tháng</Text>
                    </Text>
                    <Text style={styles.title} numberOfLines={2}>{room.title}</Text>
                    <Text style={styles.meta}>
                        {[room.area ? `${room.area}m²` : null, room.building_name].filter(Boolean).join(' · ')}
                    </Text>
                    {address ? <Text style={styles.meta} numberOfLines={1}>{address}</Text> : null}
                </View>
            </Pressable>
            {onToggleSave ? (
                <Pressable
                    style={styles.heart}
                    onPress={() => onToggleSave(room.listing_id)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={saved ? 'Bỏ lưu tin' : 'Lưu tin'}
                >
                    <MaterialIcons name={saved ? 'favorite' : 'favorite-border'} size={22} color={saved ? colors.danger : colors.text} />
                </Pressable>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    card: { backgroundColor: colors.card, borderRadius: 16, overflow: 'hidden' },
    cover: { width: '100%', height: 180, backgroundColor: colors.border },
    noCover: { alignItems: 'center', justifyContent: 'center' },
    badge: {
        position: 'absolute', top: 10, left: 10, backgroundColor: colors.badge, color: '#fff',
        fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, overflow: 'hidden',
    },
    heart: {
        position: 'absolute', top: 8, right: 8, width: 38, height: 38, borderRadius: 19,
        backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center',
    },
    body: { padding: 14, gap: 4 },
    price: { fontSize: 20, fontWeight: '800', color: colors.primary },
    unit: { fontSize: 13, fontWeight: '400', color: colors.muted },
    title: { fontSize: 16, fontWeight: '600', color: colors.text },
    meta: { fontSize: 13, color: colors.muted },
});
