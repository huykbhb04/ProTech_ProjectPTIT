/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            colors: {
                primary: '#2563eb',
                surface: '#faf8ff',
                'surface-low': '#f3f3fe',
            },
            fontFamily: {
                sans: ['"Be Vietnam Pro"', 'Inter', 'sans-serif'],
            },
        },
    },
    plugins: [],
}
