import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// SecureStore has no browser version; localStorage only serves `npm run web`.
const web = Platform.OS === 'web';

export const readSession = async () => {
    const raw = web ? localStorage.getItem('session') : await SecureStore.getItemAsync('session');
    try {
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

export const writeSession = async session => {
    if (!session) {
        if (web) localStorage.removeItem('session');
        else await SecureStore.deleteItemAsync('session');
        return;
    }
    const raw = JSON.stringify(session);
    if (web) localStorage.setItem('session', raw);
    else await SecureStore.setItemAsync('session', raw);
};
