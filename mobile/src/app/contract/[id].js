import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import SignaturePad from '../../components/SignaturePad';
import { Button, Card, Chips, ErrorBox, Field, Loading, Row, Screen, styles } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { contractStatus, formatDate, formatMoney, upcomingDays } from '../../lib/booking';
import { addMonths, contractSections, fillContract, parseViDate, toViDate } from '../../lib/forms';
import { imagePart, pickImage } from '../../lib/pickImage';
import { useLoad } from '../../lib/useLoad';

const DURATIONS = [3, 6, 12, 24].map(months => ({ value: months, label: `${months} tháng` }));

export default function Contract() {
    const { id, bookingId: fromBooking } = useLocalSearchParams();
    const { api } = useAuth();
    const detail = useLoad(async () => {
        const data = await api.request(`/contracts/${id}${fromBooking ? `?bookingId=${fromBooking}` : ''}`);
        // The document fills the {{placeholders}}; an unclaimed draft has none yet.
        const document = await api.request(`/contracts/${id}/document`).catch(() => null);
        return { ...data, sections: document?.sections || contractSections(data.contract_content) };
    }, [api, id]);
    const contract = detail.data;
    const bookingId = Number(fromBooking || contract?.booking_id) || 0;
    const starts = upcomingDays(new Date(), 14);
    const [start, setStart] = useState(starts[0].value);
    const [months, setMonths] = useState(12);
    const [info, setInfo] = useState(null);
    const [front, setFront] = useState(null);
    const [back, setBack] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [drawing, setDrawing] = useState(false);
    const pad = useRef(null);
    const set = key => value => setInfo(current => ({ ...current, [key]: value }));

    useEffect(() => {
        if (contract && !info) {
            setInfo({
                full_name: contract.tenant_full_name || contract.tenant_name || '',
                id_number: contract.tenant_id_number || '',
                dob: toViDate(contract.tenant_dob),
                address: contract.tenant_address || '',
            });
        }
    }, [contract]);

    const sign = async () => {
        const dob = parseViDate(info.dob);
        if (!info.full_name.trim() || !info.id_number.trim() || !info.address.trim() || !dob) {
            setError('Điền đủ họ tên, số CCCD, ngày sinh (ngày/tháng/năm) và địa chỉ.');
            return;
        }
        if (pad.current.isEmpty()) {
            setError('Hãy ký tên vào ô chữ ký.');
            return;
        }
        if (Boolean(front) !== Boolean(back)) {
            setError('Ảnh CCCD cần đủ cả hai mặt, hoặc để trống cả hai.');
            return;
        }
        setBusy(true);
        setError('');
        try {
            const signature = await pad.current.toDataURL();
            // Same order as the website: the dates are saved by claiming the draft.
            if (bookingId) {
                await api.request(`/contracts/${id}/claim`, {
                    method: 'PUT',
                    body: { bookingId, start_date: start, end_date: addMonths(start, months) },
                });
            }
            await api.request(`/contracts/${id}/personal-info`, {
                method: 'PUT',
                body: { full_name: info.full_name.trim(), id_number: info.id_number.trim(), dob, address: info.address.trim() },
            });
            if (front && back) {
                const body = new FormData();
                body.append('front', imagePart(front));
                body.append('back', imagePart(back));
                await api.request(`/contracts/${id}/cccd`, { method: 'PUT', body });
            }
            await api.request(`/contracts/${id}/tenant-signature`, { method: 'PUT', body: { signature } });
            await api.request(`/contracts/${id}/tenant-sign`, { method: 'PUT' });
            await detail.reload();
        } catch (failure) {
            setError(failure.message);
        }
        setBusy(false);
    };

    const choose = setter => async () => {
        const asset = await pickImage();
        if (asset) setter(asset);
    };

    const draft = contract?.status === 'draft';

    // A draft carries placeholder dates, so fill it with what is about to be signed.
    const terms = () => {
        if (!draft || !bookingId) return contract.sections;
        const money = value => formatMoney(value).replace('đ', '');
        return fillContract(contractSections(contract.contract_content), {
            contract_date: formatDate(upcomingDays(new Date(), 1)[0].value),
            building_name: contract.building_name,
            building_address: contract.building_address,
            room_number: contract.room_number,
            landlord_name: contract.landlord_name,
            landlord_phone: contract.landlord_phone,
            landlord_address: contract.building_address,
            tenant_name: info.full_name,
            tenant_id_number: info.id_number,
            tenant_dob: info.dob,
            tenant_address: info.address,
            start_date: formatDate(start),
            end_date: formatDate(addMonths(start, months)),
            monthly_price: money(contract.monthly_price),
            deposit_amount: money(contract.deposit_amount),
            payment_day: contract.payment_day,
        });
    };

    return (
        <Screen back title={contract?.contract_code || 'Hợp đồng'} edges={['top', 'left', 'right', 'bottom']}>
            <ErrorBox message={detail.error} onRetry={detail.reload} />
            {!contract || !info ? (detail.error ? null : <Loading />) : (
                // Scrolling stops while a finger is on the signature pad.
                <ScrollView scrollEnabled={!drawing} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                    <Card>
                        <Text style={styles.sectionTitle}>Phòng {contract.room_number} · {contract.building_name}</Text>
                        <Row label="Trạng thái" value={contractStatus(contract.status)} />
                        <Row label="Chủ nhà" value={contract.landlord_name} />
                        <Row label="Giá thuê" value={`${formatMoney(contract.monthly_price)}/tháng`} />
                        <Row label="Tiền cọc" value={formatMoney(contract.deposit_amount)} />
                        <Row label="Điện" value={formatMoney(contract.electricity_price)} />
                        <Row label="Nước" value={formatMoney(contract.water_price)} />
                        <Row label="Phí dịch vụ (mỗi người/tháng)" value={formatMoney(contract.service_price)} />
                        <Row label="Số người ở" value={`${contract.occupants || 1} người`} />
                        <Row label="Tổng phí dịch vụ/tháng" value={formatMoney(Number(contract.service_price || 0) * (contract.occupants || 1))} />
                        {draft && bookingId ? null : (
                            <Row label="Thời hạn" value={`${formatDate(contract.start_date)} – ${formatDate(contract.end_date)}`} />
                        )}
                    </Card>

                    <Card>
                        <Text style={styles.sectionTitle}>Điều khoản</Text>
                        {terms().map((section, index) => (
                            <Text key={index} style={styles.body}>
                                {section.heading ? <Text style={{ fontWeight: '700' }}>{section.heading}{'\n'}</Text> : null}
                                {section.body}
                            </Text>
                        ))}
                    </Card>

                    {draft ? (
                        <>
                            {bookingId ? (
                                <Card>
                                    <Text style={styles.label}>Ngày bắt đầu</Text>
                                    <Chips options={starts} value={start} onChange={setStart} />
                                    <Text style={styles.label}>Thời hạn thuê</Text>
                                    <Chips options={DURATIONS} value={months} onChange={setMonths} />
                                    <Text style={styles.muted}>Kết thúc ngày {formatDate(addMonths(start, months))}</Text>
                                </Card>
                            ) : null}
                            <Field label="Họ tên" value={info.full_name} onChangeText={set('full_name')} />
                            <Field label="Số CCCD" value={info.id_number} onChangeText={set('id_number')} keyboardType="number-pad" />
                            <Field label="Ngày sinh (ngày/tháng/năm)" value={info.dob} onChangeText={set('dob')} />
                            <Field label="Địa chỉ thường trú" value={info.address} onChangeText={set('address')} />
                            <Text style={styles.label}>Ảnh CCCD (không bắt buộc)</Text>
                            <Button title={front ? 'Đã chọn mặt trước' : 'Chọn mặt trước'} variant="secondary" onPress={choose(setFront)} />
                            <Button title={back ? 'Đã chọn mặt sau' : 'Chọn mặt sau'} variant="secondary" onPress={choose(setBack)} />
                            <Text style={styles.label}>Chữ ký</Text>
                            <SignaturePad ref={pad} onDrawing={setDrawing} />
                            <Button title="Ký lại" variant="secondary" onPress={() => pad.current.clear()} />
                            {error ? <Text style={styles.errorText}>{error}</Text> : null}
                            <Button title="Ký hợp đồng" onPress={sign} busy={busy} />
                        </>
                    ) : contract.tenant_signature_data ? (
                        <Card>
                            <Text style={styles.sectionTitle}>Chữ ký của bạn</Text>
                            <Image source={{ uri: contract.tenant_signature_data }} style={{ height: 120 }} resizeMode="contain" />
                        </Card>
                    ) : null}
                </ScrollView>
            )}
        </Screen>
    );
}
