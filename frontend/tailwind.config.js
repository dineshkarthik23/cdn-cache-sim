export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Menlo', 'Consolas', 'Liberation Mono', 'monospace'],
      },
      colors: {
        bg: '#0b0e14',
        surface: '#13171f',
        'surface-alt': '#191e28',
        border: '#252c3d',
        hair: '#1c2130',
        'text-primary': '#c9d4e8',
        'text-secondary': '#7a889e',
        'text-muted': '#48566b',
        accent: '#7b97f5',
        'accent-dark': '#5f7ee0',
        lru: '#2ec4b6',
        lfu: '#e6a817',
        fifo: '#a78bfa',
        success: '#34d399',
        danger: '#f87171',
      },
    },
  },
  plugins: [],
};
