import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '../context/auth';
import { colors } from '../theme';

function Screens() {
    const { user, ready } = useAuth();

    if (!ready) {
        return (
            <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
                <ActivityIndicator color={colors.primary} size="large" />
            </View>
        );
    }

    return (
        <Stack screenOptions={{ headerShown: false }}>
            <Stack.Protected guard={Boolean(user)}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="room/[id]" />
                <Stack.Screen name="book/[id]" />
                <Stack.Screen name="report/[id]" />
                <Stack.Screen name="chat/[id]" />
                <Stack.Screen name="contract/[id]" />
                <Stack.Screen name="bill/[id]" />
                <Stack.Screen name="maintenance" />
                <Stack.Screen name="profile" />
                <Stack.Screen name="notifications" />
            </Stack.Protected>
            <Stack.Protected guard={!user}>
                <Stack.Screen name="login" />
                <Stack.Screen name="register" />
                <Stack.Screen name="forgot" />
            </Stack.Protected>
        </Stack>
    );
}

export default function RootLayout() {
    return (
        <SafeAreaProvider>
            <AuthProvider>
                <StatusBar style="dark" />
                <Screens />
            </AuthProvider>
        </SafeAreaProvider>
    );
}
