// Guests look for a room; tenants live in one. The menus are the website's two menus.
const TABS = {
    guest: ['discover', 'bookings', 'roommates', 'messages', 'saved', 'account'],
    tenant: ['home', 'my-contract', 'bills', 'discover', 'account'],
};

export const TAB_NAMES = [...new Set([...TABS.tenant, ...TABS.guest])];

export const tabsFor = role => TABS[role === 'tenant' ? 'tenant' : 'guest'];
export const canSaveListings = role => role === 'guest';
// The server refuses roommate matching to anyone who already rents.
export const canFindRoommates = role => role === 'guest';
