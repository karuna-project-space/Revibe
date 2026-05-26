import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          DEFAULT: '#1a100a',
          surface: '#251812',
          elevated: '#33241b',
          muted: '#3f2d22',
        },
        cream: {
          DEFAULT: '#f5ebd8',
          soft: '#ece3cf',
          muted: '#c4b29c',
          dim: '#8a7a68',
        },
        ink: { DEFAULT: '#1a100a', muted: '#4a3724' },
        accent: { DEFAULT: '#c8a35a', soft: '#e7d6a3', deep: '#8a6b3a' },
        terracotta: { DEFAULT: '#b56439', soft: '#d2865e' },
        sage: { DEFAULT: '#7a8a76', soft: '#a7b29f' },
      },
      fontFamily: {
        display: ['var(--font-fraunces)', 'Georgia', 'serif'],
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
      },
      letterSpacing: { widest: '0.2em' },
      borderRadius: { '4xl': '32px', '5xl': '40px' },
    },
  },
  plugins: [],
};

export default config;
