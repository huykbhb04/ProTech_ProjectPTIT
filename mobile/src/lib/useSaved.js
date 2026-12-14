import { useAuth } from '../context/auth';
import { canSaveListings } from './roles';
import { useLoad } from './useLoad';

// Saving is a guest feature on the website; tenants do not get it.
export function useSaved() {
    const { api, user } = useAuth();
    const guest = canSaveListings(user?.role);
    const { data, setData, reload } = useLoad(
        async () => (guest ? (await api.request('/saved-listings/ids')).map(Number) : []),
        [api, guest],
    );
    const ids = data || [];

    const toggle = async listingId => {
        const { isSaved } = await api.request('/saved-listings/toggle', { method: 'POST', body: { listingId } });
        const id = Number(listingId);
        setData(current => (isSaved ? [...(current || []), id] : (current || []).filter(item => item !== id)));
    };

    return { enabled: guest, isSaved: id => ids.includes(Number(id)), toggle, reload };
}
