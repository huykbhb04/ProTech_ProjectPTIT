import { useState } from 'react';
import {
    ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable,
    RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { colors } from '../theme';

// Alert.alert does nothing in a browser, so the web preview uses confirm().
export const confirmAction = (title, message, onYes) => {
    if (Platform.OS === 'web') {
        if (window.confirm(`${title}\n${message}`)) onYes();
        return;
    }
    Alert.alert(title, message, [
        { text: 'Không', style: 'cancel' },
        { text: 'Đồng ý', style: 'destructive', onPress: onYes },
    ]);
};

export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function Screen({ title, subtitle, back = false, right, children, edges = ['top', 'left', 'right'] }) {
    return (
        <SafeAreaView style={styles.screen} edges={edges}>
            <View style={styles.header}>
                {back ? (
                    <Pressable onPress={goBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Quay lại">
                        <MaterialIcons name="arrow-back" size={24} color={colors.text} />
                    </Pressable>
                ) : null}
                <View style={{ flex: 1 }}>
                    <Text style={back ? styles.smallHeading : styles.heading} numberOfLines={1}>{title}</Text>
                    {subtitle ? <Text style={styles.muted} numberOfLines={1}>{subtitle}</Text> : null}
                </View>
                {right}
            </View>
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                {children}
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

export function Scroll({ children, refreshing, onRefresh, contentStyle }) {
    return (
        <ScrollView
            contentContainerStyle={[styles.scroll, contentStyle]}
            keyboardShouldPersistTaps="handled"
            refreshControl={onRefresh
                ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.primary} />
                : undefined}
        >
            {children}
        </ScrollView>
    );
}

export const Card = ({ children, style }) => <View style={[styles.card, style]}>{children}</View>;

export const Loading = () => <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} size="large" />;

export const Empty = ({ children }) => <Text style={styles.empty}>{children}</Text>;

export function ErrorBox({ message, onRetry }) {
    if (!message) return null;
    return (
        <View style={styles.errorBox}>
            <Text style={styles.errorText}>{message}</Text>
            {onRetry ? (
                <Pressable onPress={onRetry} accessibilityRole="button">
                    <Text style={styles.link}>Thử lại</Text>
                </Pressable>
            ) : null}
        </View>
    );
}

export function Button({ title, onPress, busy, disabled, variant = 'primary', icon }) {
    const outline = variant !== 'primary';
    const tint = variant === 'danger' ? colors.danger : colors.primary;
    return (
        <Pressable
            style={[styles.button, outline ? { borderWidth: 1, borderColor: tint } : { backgroundColor: tint },
                (busy || disabled) && { opacity: 0.55 }]}
            onPress={onPress}
            disabled={busy || disabled}
            accessibilityRole="button"
        >
            {busy ? <ActivityIndicator color={outline ? tint : '#fff'} /> : (
                <>
                    {icon ? <MaterialIcons name={icon} size={20} color={outline ? tint : '#fff'} /> : null}
                    <Text style={[styles.buttonText, outline && { color: tint }]}>{title}</Text>
                </>
            )}
        </Pressable>
    );
}

export function Field({ label, secure, multiline, style, ...props }) {
    const [visible, setVisible] = useState(false);
    return (
        <View style={{ marginBottom: 14 }}>
            {label ? <Text style={styles.label}>{label}</Text> : null}
            <View style={[styles.input, multiline && { height: 96, alignItems: 'flex-start' }, style]}>
                <TextInput
                    style={[styles.inputText, multiline && { textAlignVertical: 'top', paddingTop: 12 }]}
                    placeholderTextColor={colors.muted}
                    secureTextEntry={secure && !visible}
                    autoCapitalize={secure ? 'none' : props.autoCapitalize}
                    multiline={multiline}
                    accessibilityLabel={label || props.placeholder}
                    {...props}
                />
                {secure ? (
                    <Pressable
                        onPress={() => setVisible(value => !value)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                        <MaterialIcons name={visible ? 'visibility-off' : 'visibility'} size={22} color={colors.muted} />
                    </Pressable>
                ) : null}
            </View>
        </View>
    );
}

export function Chips({ options, value, onChange }) {
    return (
        <View style={styles.chips}>
            {options.map(option => {
                const selected = option.value === value;
                return (
                    <Pressable
                        key={String(option.value)}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => onChange(option.value)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                    >
                        <Text style={[styles.chipText, selected && { color: '#fff' }]}>{option.label}</Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

export const Row = ({ label, value }) => (
    <View style={styles.row}>
        <Text style={styles.muted}>{label}</Text>
        <Text style={styles.rowValue}>{value}</Text>
    </View>
);

export const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
    heading: { fontSize: 24, fontWeight: '800', color: colors.text },
    smallHeading: { fontSize: 18, fontWeight: '700', color: colors.text },
    sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 8 },
    muted: { fontSize: 13, color: colors.muted },
    body: { fontSize: 14, color: colors.text, lineHeight: 21 },
    link: { color: colors.primary, fontWeight: '700' },
    scroll: { padding: 16, paddingBottom: 32, gap: 14 },
    card: { backgroundColor: colors.card, borderRadius: 16, padding: 14, gap: 6 },
    empty: { textAlign: 'center', color: colors.muted, marginTop: 40, paddingHorizontal: 24 },
    errorBox: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginVertical: 8 },
    errorText: { flex: 1, color: colors.danger },
    button: {
        minHeight: 48, borderRadius: 12, flexDirection: 'row', gap: 8, paddingHorizontal: 16,
        alignItems: 'center', justifyContent: 'center',
    },
    buttonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
    label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6 },
    input: {
        height: 50, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.card,
        paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center',
    },
    inputText: { flex: 1, fontSize: 15, color: colors.text, alignSelf: 'stretch' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
        borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8,
        backgroundColor: colors.card,
    },
    chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    chipText: { fontSize: 13, color: colors.text },
    row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 3 },
    rowValue: { flexShrink: 1, textAlign: 'right', fontSize: 14, color: colors.text, fontWeight: '600' },
});
