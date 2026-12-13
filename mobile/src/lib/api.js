export class ApiError extends Error {
    constructor(message, status) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

// fetch wrapper for the same backend the website uses. status 0 = no response.
export const createApi = ({ baseUrl, getToken = () => null, onUnauthorized = () => {}, fetchImpl = fetch }) => ({
    async request(path, { method = 'GET', body } = {}) {
        const token = getToken();
        const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
        const headers = isForm ? {} : { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;

        let response;
        let text;
        try {
            response = await fetchImpl(`${baseUrl}${path}`, {
                method,
                headers,
                body: body === undefined || isForm ? body : JSON.stringify(body),
            });
            text = await response.text();
        } catch {
            throw new ApiError('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.', 0);
        }

        let data = null;
        try {
            data = text ? JSON.parse(text) : null;
        } catch {
            // A proxy or crash page, not an API answer.
        }

        if (!response.ok) {
            // A 401 without a token is just a wrong password, not an expired session.
            if (response.status === 401 && token) onUnauthorized();
            throw new ApiError(data?.message || `Máy chủ báo lỗi ${response.status}.`, response.status);
        }
        return data;
    },
});
