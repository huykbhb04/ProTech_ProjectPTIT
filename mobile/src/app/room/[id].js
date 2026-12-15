import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';

import { Button, Card, Empty, ErrorBox, Loading, Row, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { formatMoney, roomFeatures } from '../../lib/booking';
import { API_URL } from '../../lib/config';
import { assetUrl, formatPrice } from '../../lib/listings';
import { useLoad } from '../../lib/useLoad';
import { useSaved } from '../../lib/useSaved';
import { colors } from '../../theme';

export default function RoomDetail() {
    const { id } = useLocalSearchParams();
    const { api } = useAuth();
    const { width } = useWindowDimensions();
    const saved = useSaved();
    const detail = useLoad(async () => ({
        room: await api.request(`/listings/room/${id}`),
        booked: (await api.request(`/bookings/user-status/${id}`)).hasBooking,
    }), [api, id]);
    const [busy, setBusy] = useState(false);
    const [actionError, setActionError] = useState('');
    const room = detail.data?.room;
    const listingId = room?.listing_id;

    useEffect(() => {
        // A missed view count must not bother the reader.
        if (listingId) api.request(`/listings/${listingId}/view`, { method: 'POST' }).catch(() => {});
    }, [api, listingId]);

    const act = async action => {
        setBusy(true);
        setActionError('');
        try {
            await action();
        } catch (failure) {
            setActionError(failure.message);
        }
        setBusy(false);
    };

    const message = () => act(async () => {
        const { conversationId } = await api.request(`/chat/conversations/direct/landlord/${room.landlord_id}`, {
            method: 'POST',
            body: { roomId: Number(id) },
        });
        router.push(`/chat/${conversationId}?title=${encodeURIComponent(room.landlord_name || 'Chủ nhà')}`);
    });

    const openMap = () => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(room.address)}`);
    const features = room ? roomFeatures(room) : [];

    return (
        <Screen
            back
            title="Chi tiết phòng"
            edges={['top', 'left', 'right', 'bottom']}
            right={room && saved.enabled ? (
                <Pressable
                    onPress={() => act(() => saved.toggle(listingId))}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={saved.isSaved(listingId) ? 'Bỏ lưu tin' : 'Lưu tin'}
                >
                    <MaterialIcons
                        name={saved.isSaved(listingId) ? 'favorite' : 'favorite-border'}
                        size={26}
                        color={saved.isSaved(listingId) ? colors.danger : colors.text}
                    />
                </Pressable>
            ) : null}
        >
            <ErrorBox message={detail.error} onRetry={detail.reload} />
            <ErrorBox message={actionError} />
            {!detail.data ? (detail.error ? null : <Loading />) : !room ? <Empty>Tin đăng này không còn nữa.</Empty> : (
                <Scroll refreshing={detail.refreshing} onRefresh={detail.refresh}>
                    {room.images?.length ? (
                        <ScrollView horizontal pagingEnabled style={{ marginHorizontal: -16 }}>
                            {room.images.map(url => (
                                <Image key={url} source={{ uri: assetUrl(url, API_URL) }} style={{ width, height: 240 }} />
                            ))}
                        </ScrollView>
                    ) : null}

                    <View style={{ gap: 4 }}>
                        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.primary }}>
                            {formatPrice(room.rent_price)}<Text style={styles.muted}>/tháng</Text>
                        </Text>
                        <Text style={styles.smallHeading}>{room.title}</Text>
                        <Text style={styles.muted}>
                            {[`Phòng ${room.room_number}`, room.building_name, room.area ? `${room.area}m²` : null].filter(Boolean).join(' · ')}
                        </Text>
                    </View>

                    <Card>
                        <Text style={styles.sectionTitle}>Chi phí</Text>
                        <Row label="Tiền cọc" value={formatMoney(room.deposit_amount)} />
                        <Row label="Điện (mỗi số)" value={formatMoney(room.electricity_price)} />
                        <Row label="Nước (mỗi khối)" value={formatMoney(room.water_price)} />
                        <Row label="Phí dịch vụ (mỗi người/tháng)" value={formatMoney(room.service_price)} />
                    </Card>

                    {features.length || room.furniture_level ? (
                        <Card>
                            <Text style={styles.sectionTitle}>Tiện ích</Text>
                            {room.furniture_level ? <Text style={styles.body}>{room.furniture_level}</Text> : null}
                            <Text style={styles.body}>{features.join(' · ')}</Text>
                        </Card>
                    ) : null}

                    {room.description ? (
                        <Card>
                            <Text style={styles.sectionTitle}>Mô tả</Text>
                            <Text style={styles.body}>{room.description}</Text>
                        </Card>
                    ) : null}

                    <Card>
                        <Text style={styles.sectionTitle}>Địa chỉ</Text>
                        <Text style={styles.body}>{room.address}</Text>
                        <Text style={styles.link} onPress={openMap} accessibilityRole="link">Mở bản đồ</Text>
                    </Card>

                    <Card>
                        <Text style={styles.sectionTitle}>Chủ nhà</Text>
                        <Text style={styles.body}>{room.landlord_name}</Text>
                        {room.landlord_phone ? (
                            <Text style={styles.link} onPress={() => Linking.openURL(`tel:${room.landlord_phone}`)} accessibilityRole="link">
                                Gọi {room.landlord_phone}
                            </Text>
                        ) : null}
                    </Card>

                    <Button title="Nhắn tin cho chủ nhà" variant="secondary" icon="chat-bubble-outline" onPress={message} busy={busy} />
                    {detail.data.booked ? (
                        <Button title="Bạn đã có lịch hẹn · Xem" icon="event" onPress={() => router.push('/bookings')} />
                    ) : (
                        <Button title="Đặt lịch xem phòng" icon="event" onPress={() => router.push(`/book/${id}`)} />
                    )}
                    <Text style={[styles.muted, { textAlign: 'center' }]} onPress={() => router.push(`/report/${listingId}`)} accessibilityRole="link">
                        Báo cáo tin đăng này
                    </Text>
                </Scroll>
            )}
        </Screen>
    );
}
