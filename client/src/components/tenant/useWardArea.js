import { useEffect, useState } from 'react';
import { geocodeWard } from '../../utils/wardArea';

// The ward chosen in the header, remembered between visits and pages.
const WARD_KEY = 'discover-ward';

const loadWard = () => {
    try {
        const saved = JSON.parse(localStorage.getItem(WARD_KEY));
        return saved?.ward && saved?.province ? saved : null;
    } catch {
        return null;
    }
};

export const saveWard = ward => {
    try {
        if (ward) localStorage.setItem(WARD_KEY, JSON.stringify(ward));
        else localStorage.removeItem(WARD_KEY);
    } catch {
        // Private windows may refuse; the choice then lasts until the page is left.
    }
};

export const useWardArea = () => {
    const [ward, setWard] = useState(loadWard);

    useEffect(() => { saveWard(ward); }, [ward]);

    // A position that could not be found last time is looked for again.
    useEffect(() => {
        if (!ward || ward.center) return undefined;
        const controller = new AbortController();
        geocodeWard(ward, { signal: controller.signal })
            .then(center => {
                if (center && !controller.signal.aborted) setWard({ ...ward, center });
            })
            .catch(() => {});
        return () => controller.abort();
    }, [ward]);

    return [ward, setWard];
};
