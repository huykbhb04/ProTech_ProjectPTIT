import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { Button, Card, Chips, Empty, ErrorBox, Field, Loading, Screen, Scroll, styles } from '../components/ui';
import { useAuth } from '../context/auth';
import { formatMoney } from '../lib/booking';
import { DISTRICTS, formFromProfile, profileError, profilePayload } from '../lib/roommate';
import { useLoad } from '../lib/useLoad';
import { colors } from '../theme';

const options = pairs => pairs.map(([value, label]) => ({ value, label }));
const times = list => list.map(value => ({ value, label: value }));

const CHOICES = [
    ['gender', 'Giới tính', options([['male', 'Nam'], ['female', 'Nữ'], ['other', 'Khác']])],
    ['smoking', 'Hút thuốc', options([['not_allowed', 'Không chấp nhận'], ['allowed_has', 'Tôi có hút'], ['no_preference', 'Sao cũng được']])],
    ['pets', 'Thú cưng', options([['not_allowed', 'Không chấp nhận'], ['allowed_has', 'Tôi có nuôi'], ['no_preference', 'Sao cũng được']])],
    ['cleanliness', 'Gọn gàng', options([[1, 'Rất gọn'], [2, 'Khá gọn'], [3, 'Bình thường'], [4, 'Thoải mái']])],
    ['shared_meals', 'Ăn chung', options([[1, 'Tự túc'], [2, 'Thỉnh thoảng'], [3, 'Thường xuyên']])],
    ['sleep_start', 'Đi ngủ từ', times(['21:00', '22:00', '23:00', '00:00', '01:00'])],
    ['sleep_end', 'Đi ngủ đến', times(['22:00', '23:00', '00:00', '01:00', '02:00'])],
    ['wake_start', 'Thức dậy từ', times(['05:00', '06:00', '07:00', '08:00', '09:00'])],
    ['wake_end', 'Thức dậy đến', times(['06:00', '07:00', '08:00', '09:00', '10:00'])],
];
const RADIUS = options([[1000, '1 km'], [3000, '3 km'], [5000, '5 km'], [10000, '10 km']]);
const LEASE = options([[3, '3 tháng'], [6, '6 tháng'], [12, '12 tháng'], [24, 'Trên 12 tháng']]);
const STATUS = options([['active', 'Đang tìm'], ['hidden', 'Tạm ẩn'], ['matched', 'Đã tìm được']]);

export default function Roommates() {
    const { api } = useAuth();
    const own = useLoad(() => api.request('/roommates/profile'), [api]);
    const [form, setForm] = useState(null);
    const [editing, setEditing] = useState(false);
    const [matches, setMatches] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const profile = own.data?.profile;
    const set = key => value => setForm(current => ({ ...current, [key]: value }));

    useEffect(() => {
        if (own.data && !form) {
            setForm(formFromProfile(profile));
            setEditing(!profile);
        }
    }, [own.data]);

    const run = async action => {
        setBusy(true);
        setError('');
        try {
            await action();
        } catch (failure) {
            setError(failure.message);
        }
        setBusy(false);
    };

    const search = () => run(async () => setMatches(await api.request('/roommates/matches')));

    const save = () => {
        const problem = profileError(form);
        if (problem) return setError(problem);
        return run(async () => {
            await api.request('/roommates/profile', { method: 'POST', body: profilePayload(form) });
            await own.reload();
            setEditing(false);
            setMatches(null);
        });
    };

    const setStatus = status => run(async () => {
        await api.request('/roommates/profile/status', { method: 'PATCH', body: { status } });
        await own.reload();
        setMatches(null);
    });

    const toggleSave = match => run(async () => {
        const { isSaved } = await api.request('/roommates/saved/toggle', { method: 'POST', body: { targetUserId: match.user_id } });
        setMatches(list => list.map(item => (item.user_id === match.user_id ? { ...item, is_saved: isSaved } : item)));
    });

    const message = match => run(async () => {
        const { conversationId } = await api.request(`/chat/conversations/direct/${match.user_id}`, { method: 'POST' });
        router.push(`/chat/${conversationId}?title=${encodeURIComponent(match.full_name)}`);
    });

    // A place picked on the website is offered next to the districts.
    const districts = Object.keys(DISTRICTS).concat(form?.area && !DISTRICTS[form.area.label] ? [form.area.label] : []);

    return (
        <Screen back title="Tìm bạn ở ghép" edges={['top', 'left', 'right', 'bottom']}>
            <ErrorBox message={own.error} onRetry={own.reload} />
            {!form ? (own.error ? null : <Loading />) : (
                <Scroll>
                    {editing ? (
                        <>
                            {CHOICES.map(([key, label, list]) => (
                                <View key={key}>
                                    <Text style={styles.label}>{label}</Text>
                                    <Chips options={list} value={form[key]} onChange={set(key)} />
                                </View>
                            ))}
                            <Text style={styles.label}>Khu vực</Text>
                            <Chips options={times(districts)} value={form.district} onChange={set('district')} />
                            <Text style={styles.label}>Bán kính</Text>
                            <Chips options={RADIUS} value={form.radius_meters} onChange={set('radius_meters')} />
                            <Field label="Ngân sách từ (triệu)" value={form.budgetMin} onChangeText={set('budgetMin')} keyboardType="decimal-pad" />
                            <Field label="Ngân sách đến (triệu)" value={form.budgetMax} onChangeText={set('budgetMax')} keyboardType="decimal-pad" />
                            <Field label="Ngày chuyển vào (ngày/tháng/năm)" value={form.moveIn} onChangeText={set('moveIn')} placeholder="01/01/2027" />
                            <Text style={styles.label}>Thời gian thuê</Text>
                            <Chips options={LEASE} value={form.lease_months} onChange={set('lease_months')} />
                            {error ? <Text style={styles.errorText}>{error}</Text> : null}
                            <Button title="Lưu hồ sơ" onPress={save} busy={busy} />
                        </>
                    ) : (
                        <>
                            <Card>
                                <Text style={styles.sectionTitle}>Trạng thái của bạn</Text>
                                <Chips options={STATUS} value={profile?.status} onChange={setStatus} />
                            </Card>
                            <Button title="Sửa hồ sơ" variant="secondary" onPress={() => setEditing(true)} />
                            {profile?.status === 'active' ? <Button title="Tìm người phù hợp" icon="group" onPress={search} busy={busy} /> : null}
                            {error ? <Text style={styles.errorText}>{error}</Text> : null}
                            {matches?.length === 0 ? <Empty>Chưa có ai phù hợp với hồ sơ của bạn.</Empty> : null}
                            {matches?.map(match => (
                                <Card key={match.user_id}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <Text style={[styles.sectionTitle, { flex: 1, marginBottom: 0 }]}>
                                            {match.full_name}{match.age ? `, ${match.age} tuổi` : ''}
                                        </Text>
                                        <Text style={styles.link}>{Math.round(match.match_score)}%</Text>
                                        <Pressable
                                            onPress={() => toggleSave(match)}
                                            hitSlop={8}
                                            accessibilityRole="button"
                                            accessibilityLabel={match.is_saved ? 'Bỏ quan tâm' : 'Quan tâm'}
                                        >
                                            <MaterialIcons name={match.is_saved ? 'favorite' : 'favorite-border'} size={22} color={match.is_saved ? colors.danger : colors.muted} />
                                        </Pressable>
                                    </View>
                                    <Text style={styles.body}>{formatMoney(match.budget_min)} – {formatMoney(match.budget_max)} · {match.location_label}</Text>
                                    <Text style={styles.muted}>{match.habit_tags?.join(' · ')}</Text>
                                    <Button title="Nhắn tin" variant="secondary" onPress={() => message(match)} disabled={busy} />
                                </Card>
                            ))}
                        </>
                    )}
                </Scroll>
            )}
        </Screen>
    );
}
