export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        heading: ['Manrope', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      colors: {
        bg: 'var(--page)',
        surface: 'var(--surface)',
        'surface-alt': 'var(--surface-raised)',
        border: 'var(--border)',
        'text-primary': 'var(--text)',
        'text-secondary': 'var(--text-secondary)',
        'text-muted': 'var(--text-muted)',
        accent: 'var(--accent)',
        'accent-soft': 'var(--accent-soft)',
        lru: 'var(--lru)',
        lfu: 'var(--lfu)',
        fifo: 'var(--fifo)',
        success: 'var(--success)',
        danger: 'var(--danger)',
      },
    },
  },
  plugins: [],
};
