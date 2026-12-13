import { useState } from 'react';
import {
    ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
    ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useAuth } from '../context/auth';
import { colors } from '../theme';

export default function Login() {
    const { signIn } = useAuth();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [visible, setVisible] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async () => {
        if (busy) return;
        if (!email.trim() || !password) {
            setError('Nhập email và mật khẩu.');
            return;
        }
        setError('');
        setBusy(true);
        try {
            await signIn(email, password);
        } catch (failure) {
            setError(failure.message);
            setBusy(false);
        }
    };

    return (
        <SafeAreaView style={styles.screen}>
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                    <Text style={styles.brand}>SmartPropTech</Text>
                    <Text style={styles.subtitle}>Đăng nhập để tìm phòng</Text>

                    <Text style={styles.label}>Email</Text>
                    <TextInput
                        style={styles.input}
                        value={email}
                        onChangeText={setEmail}
                        autoCapitalize="none"
                        autoComplete="email"
                        keyboardType="email-address"
                        accessibilityLabel="Email"
                    />

                    <Text style={styles.label}>Mật khẩu</Text>
                    <View style={[styles.input, styles.passwordRow]}>
                        <TextInput
                            style={styles.passwordInput}
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry={!visible}
                            autoCapitalize="none"
                            autoComplete="current-password"
                            onSubmitEditing={submit}
                            accessibilityLabel="Mật khẩu"
                        />
                        <Pressable
                            onPress={() => setVisible(value => !value)}
                            hitSlop={10}
                            accessibilityRole="button"
                            accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        >
                            <MaterialIcons name={visible ? 'visibility-off' : 'visibility'} size={22} color={colors.muted} />
                        </Pressable>
                    </View>

                    {error ? <Text style={styles.error}>{error}</Text> : null}

                    <Pressable
                        style={[styles.button, busy && { opacity: 0.6 }]}
                        onPress={submit}
                        disabled={busy}
                        accessibilityRole="button"
                    >
                        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Đăng nhập</Text>}
                    </Pressable>
                    <View style={styles.links}>
                        <Text style={styles.link} onPress={() => router.push('/register')} accessibilityRole="link">Đăng ký</Text>
                        <Text style={styles.link} onPress={() => router.push('/forgot')} accessibilityRole="link">Quên mật khẩu?</Text>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
    brand: { fontSize: 30, fontWeight: '800', color: colors.primary, textAlign: 'center' },
    subtitle: { fontSize: 15, color: colors.muted, textAlign: 'center', marginTop: 6, marginBottom: 28 },
    label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6 },
    input: {
        height: 50, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
        backgroundColor: colors.card, paddingHorizontal: 14, fontSize: 16, color: colors.text, marginBottom: 16,
    },
    passwordRow: { flexDirection: 'row', alignItems: 'center' },
    passwordInput: { flex: 1, fontSize: 16, color: colors.text, height: '100%' },
    error: { color: colors.danger, marginBottom: 14, fontSize: 14 },
    button: {
        height: 50, borderRadius: 12, backgroundColor: colors.primary,
        alignItems: 'center', justifyContent: 'center', marginTop: 4,
    },
    buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
    links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
    link: { color: colors.primary, fontWeight: '700', fontSize: 14 },
});
