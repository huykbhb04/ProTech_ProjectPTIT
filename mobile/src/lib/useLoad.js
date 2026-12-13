import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

// Loads when the screen gains focus, so lists are fresh after acting elsewhere.
export function useLoad(loader, deps = []) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [refreshing, setRefreshing] = useState(false);
    const latest = useRef(0);

    const reload = useCallback(async () => {
        const run = ++latest.current;
        try {
            const next = await loader();
            if (run !== latest.current) return;
            setData(next);
            setError('');
        } catch (failure) {
            if (run === latest.current) setError(failure.message);
        }
    }, deps);

    useFocusEffect(useCallback(() => { reload(); }, [reload]));

    const refresh = async () => {
        setRefreshing(true);
        await reload();
        setRefreshing(false);
    };

    return { data, setData, error, reload, refreshing, refresh };
}
