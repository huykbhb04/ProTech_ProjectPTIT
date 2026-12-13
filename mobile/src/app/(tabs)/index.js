import { Redirect } from 'expo-router';

import { useAuth } from '../../context/auth';

// A tenant starts at their room, everyone else at the room search.
export default function Start() {
    const { user } = useAuth();
    return <Redirect href={user?.role === 'tenant' ? '/home' : '/discover'} />;
}
