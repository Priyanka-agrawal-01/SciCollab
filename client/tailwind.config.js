import plugin from 'tailwindcss/plugin';

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: '#111316', // text and main buttons
        muted: '#5b626b', // secondary text
        page: '#e4e6ea', // page background
        field: '#eef0f3', // inputs and quiet buttons
        line: '#dfe2e6', // borders
        accent: { DEFAULT: '#ff4a12', deep: '#c93200' }, // deep is dark enough for text
        good: { DEFAULT: '#08794a', soft: '#e3f3ea' },
        warn: { DEFAULT: '#8a4b00', soft: '#fdf0d9' },
        danger: { DEFAULT: '#b42318', soft: '#fdeceb' },
      },
      fontFamily: {
        sans: ['Geist', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"Geist Mono"', 'Consolas', 'monospace'],
      },
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.125rem' }],
        sm: ['0.9375rem', { lineHeight: '1.375rem' }],
      },
      letterSpacing: {
        title: '-0.04em',
      },
      borderRadius: {
        panel: '22px',
      },
      boxShadow: {
        float: '0 6px 20px rgba(20, 25, 35, 0.14)',
        window: '0 0 0 1px #dfe2e6, 0 40px 80px -30px rgba(20, 25, 35, 0.35)',
      },
      backgroundImage: {
        stage: 'linear-gradient(#f4f5f7 0%, #dfe2e6 58%, #cfd3d9 100%)',
      },
    },
  },
  plugins: [
    // Low windows, where a tall toolbar would not fit
    plugin(({ addVariant }) => addVariant('short', '@media (max-height: 610px)')),
  ],
}
