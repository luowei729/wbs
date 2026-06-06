/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // OBS 风格深色主题色系
        'obs-bg': '#1e1e2e',
        'obs-panel': '#282840',
        'obs-border': '#3a3a5c',
        'obs-hover': '#35355a',
        'obs-active': '#4a4a7a',
        'obs-text': '#e0e0f0',
        'obs-text-dim': '#8888aa',
        'obs-accent': '#6366f1',
        'obs-accent-hover': '#818cf8',
        'obs-danger': '#ef4444',
        'obs-success': '#22c55e',
        'obs-warning': '#f59e0b',
      },
    },
  },
  plugins: [],
};
