import { useState } from 'react';

import RoomCard from '../../components/RoomCard';
import { Empty, ErrorBox, Loading, Screen, Scroll } from '../../components/ui';
import { useAuth } from '../../context/auth';
import { useLoad } from '../../lib/useLoad';

export default function Saved() {
    const { api } = useAuth();
    const list = useLoad(() => api.request('/saved-listings'), [api]);
    const [actionError, setActionError] = useState('');

    const remove = async listingId => {
        try {
            await api.request('/saved-listings/toggle', { method: 'POST', body: { listingId } });
            setActionError('');
            await list.reload();
        } catch (failure) {
            setActionError(failure.message);
        }
    };

    return (
        <Screen title="Tin đã lưu">
            <ErrorBox message={list.error} onRetry={list.reload} />
            <ErrorBox message={actionError} />
            {list.data === null ? (list.error ? null : <Loading />) : (
                <Scroll refreshing={list.refreshing} onRefresh={list.refresh}>
                    {list.data.length === 0 ? <Empty>Bạn chưa lưu tin nào. Bấm trái tim trên một phòng để lưu.</Empty> : null}
                    {list.data.map(room => <RoomCard key={room.listing_id} room={room} saved onToggleSave={remove} />)}
                </Scroll>
            )}
        </Screen>
    );
}
