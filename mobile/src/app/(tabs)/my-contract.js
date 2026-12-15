import { useState } from 'react';
import { Linking, Text } from 'react-native';
import { router } from 'expo-router';

import HeaderActions from '../../components/HeaderActions';
import { Button, Card, Empty, ErrorBox, Loading, Row, Screen, Scroll, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { contractStatus, formatMoney } from '../../lib/booking';
import { includedServices, localDate, parseJson } from '../../lib/tenant';
import { useLoad } from '../../lib/useLoad';

const CONDITION = { new: 'Mới', good: 'Tốt', fair: 'Trung bình', average: 'Trung bình', damaged: 'Hư hỏng' };

const known = value => value !== null && value !== undefined && value !== '';

const Section = ({ title, rows }) => (rows.length ? (
    <Card>
        <Text style={styles.sectionTitle}>{title}</Text>
        {rows.map(([label, value]) => <Row key={label} label={label} value={value} />)}
    </Card>
) : null);

// Like the website: only the contract the tenant is living under or waiting on, not the history.
export default function MyContract() {
    const { api } = useAuth();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const loaded = useLoad(async () => {
        const contract = await api.request('/contracts/tenant/current');
        const assets = contract ? await api.request(`/contracts/${contract.contract_id}/assets`).catch(() => []) : [];
        return { contract, assets };
    }, [api]);
    const contract = loaded.data?.contract;

    const message = async () => {
        setBusy(true);
        setError('');
        try {
            const { conversationId } = await api.request(`/chat/conversations/direct/landlord/${contract.landlord_id}`, {
                method: 'POST',
                body: { roomId: Number(contract.room_id) },
            });
            router.push(`/chat/${conversationId}?title=${encodeURIComponent(contract.landlord_name || 'Chủ trọ')}`);
        } catch (failure) {
            setError(failure.message);
        }
        setBusy(false);
    };

    const commitments = parseJson(contract?.service_commitments, {});

    return (
        <Screen title="Hợp đồng" right={<HeaderActions />}>
            <ErrorBox message={loaded.error} onRetry={loaded.reload} />
            <ErrorBox message={error} />
            {!loaded.data ? (loaded.error ? null : <Loading />) : (
                <Scroll refreshing={loaded.refreshing} onRefresh={loaded.refresh}>
                    {!contract ? <Empty>Bạn chưa có hợp đồng thuê phòng nào đang hiệu lực.</Empty> : (
                        <>
                            <Card>
                                <Text style={styles.smallHeading}>Phòng {contract.room_number}, {contract.building_name}</Text>
                                <Text style={styles.muted}>{contract.building_address}</Text>
                                <Row label="Trạng thái" value={contractStatus(contract.status)} />
                                <Row label="Mã" value={contract.contract_code} />
                            </Card>

                            <Section title="Thông tin hợp đồng" rows={[
                                ['Bên cho thuê', contract.landlord_name],
                                ['Bên thuê', contract.tenant_full_name || contract.tenant_name],
                                ['Thời hạn', `${localDate(contract.start_date)} – ${localDate(contract.end_date)}`],
                                ['Giá thuê', `${formatMoney(contract.monthly_price)}/tháng`],
                                ['Tiền cọc', formatMoney(contract.deposit_amount)],
                                ['Ngày thanh toán', `Ngày ${contract.payment_day || 5} hàng tháng`],
                            ]} />

                            <Section title="Chi phí dịch vụ" rows={[
                                ['Điện (mỗi số)', formatMoney(contract.electricity_price)],
                                ['Nước (mỗi khối)', formatMoney(contract.water_price)],
                                ['Phí dịch vụ (mỗi người/tháng)', formatMoney(contract.service_price)],
                                ['Số người ở', `${contract.occupants || 1} người`],
                                ['Tổng phí dịch vụ/tháng', formatMoney(Number(contract.service_price || 0) * (contract.occupants || 1))],
                                ...(Number(contract.management_fee) > 0 ? [['Phí quản lý', formatMoney(contract.management_fee)]] : []),
                                ...(Number(contract.internet_fee) > 0 ? [['Internet & Truyền hình', formatMoney(contract.internet_fee)]] : []),
                            ]} />

                            <Section title="Bàn giao phòng" rows={[
                                ...(known(contract.handover_electricity_index) ? [['Chỉ số điện ban đầu', `${contract.handover_electricity_index} kWh`]] : []),
                                ...(known(contract.handover_water_index) ? [['Chỉ số nước ban đầu', `${contract.handover_water_index} m³`]] : []),
                                ...(contract.handover_date ? [['Ngày bàn giao', localDate(contract.handover_date)]] : []),
                            ]} />

                            <Section title="Cam kết dịch vụ" rows={[
                                ['Thời gian phản hồi bảo trì', commitments.maintenance_response_time],
                                ['Trách nhiệm sửa chữa', commitments.repair_responsibility],
                            ].filter(([, value]) => known(value))} />

                            <Section title="Tiện ích đi kèm" rows={includedServices(contract.additional_services).map(item => [item.name, 'Đã gồm'])} />

                            <Section title="Tài sản bàn giao" rows={loaded.data.assets.map(item => [item.item_name, CONDITION[item.condition_status] || item.condition_status || '—'])} />

                            <Button title="Xem điều khoản hợp đồng" icon="description" onPress={() => router.push(`/contract/${contract.contract_id}`)} />
                            <Button title="Nhắn tin cho chủ trọ" variant="secondary" icon="chat-bubble-outline" busy={busy} onPress={message} />
                            {contract.landlord_phone ? (
                                <Button title={`Gọi chủ trọ ${contract.landlord_phone}`} variant="secondary" icon="phone" onPress={() => Linking.openURL(`tel:${contract.landlord_phone}`)} />
                            ) : null}
                        </>
                    )}
                </Scroll>
            )}
        </Screen>
    );
}
