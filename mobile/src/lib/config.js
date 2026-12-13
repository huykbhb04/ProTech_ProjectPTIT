// The deployed backend by default; EXPO_PUBLIC_API_URL points the app elsewhere.
export const API_URL = `${(process.env.EXPO_PUBLIC_API_URL
    || 'https://backend-smartproptech-mysql.up.railway.app').replace(/\/+$/, '')}/api`;
