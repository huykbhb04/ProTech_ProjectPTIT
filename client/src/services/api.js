
import axios from 'axios';

const getBaseURL = () => {
    if (typeof window !== 'undefined') {
        const { hostname, port } = window.location;

        // Vite development server: use Vite proxy
        if (
            (hostname === 'localhost' || hostname === '127.0.0.1') &&
            Number(port) >= 5173 &&
            Number(port) <= 5179
        ) {
            return '/api';
        }

        // Other local development servers
        if (hostname === 'localhost' || hostname === '127.0.0.1') {
            return 'http://127.0.0.1:3000/api';
        }
    }

    // Production: connect directly to Railway Backend
    const backendURL = (
        import.meta.env.VITE_API_URL ||
        'https://backend-smartproptech-mysql.up.railway.app'
    ).replace(/\/+$/, '');

    return `${backendURL}/api`;
};

const api = axios.create({
    baseURL: getBaseURL(),
    headers: {
        'Content-Type': 'application/json',
    },
});

// Attach authentication token when available
api.interceptors.request.use(
    (config) => {
        try {
            const userStr = localStorage.getItem('user');

            if (userStr) {
                const user = JSON.parse(userStr);

                if (user && user.token) {
                    config.headers['Authorization'] = `Bearer ${user.token}`;
                }
            }
        } catch (error) {
            console.error('Error parsing user from localStorage:', error);
        }

        return config;
    },
    (error) => Promise.reject(error)
);

// Handle unauthorized responses
api.interceptors.response.use(
    (response) => {
        // Một thao tác thay đổi dữ liệu có thể đổi số việc cần xử lý trên thanh bên.
        const method = String(response.config?.method || 'get').toLowerCase();
        if (method !== 'get' && typeof window !== 'undefined') {
            window.dispatchEvent(new Event('sidebar-counts:refresh'));
        }
        return response;
    },
    (error) => {
        const requestUrl = error.config?.url || '';
        const isLoginRequest = requestUrl.includes('/auth/login');
        const isOnLoginPage =
            typeof window !== 'undefined' &&
            window.location.pathname === '/login';

        if (
            error.response?.status === 401 &&
            !isLoginRequest &&
            !isOnLoginPage
        ) {
            localStorage.removeItem('user');

            if (typeof window !== 'undefined') {
                window.location.href = '/login';
            }
        }

        return Promise.reject(error);
    }
);

export default api;
