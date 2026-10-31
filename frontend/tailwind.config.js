/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fdf4ff',
          100: '#fae8ff',
          200: '#f3d0fe',
          300: '#e9a8fd',
          400: '#da74fb',
          500: '#c346f4',
          600: '#a924d9',
          700: '#8d1cb6',
          800: '#751a94',
          900: '#611a77',
        },
      },
    },
  },
  plugins: [],
};
