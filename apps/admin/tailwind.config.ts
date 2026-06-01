import type { Config } from 'tailwindcss';

// Dark navy back-office theme — see apps/merchant/tailwind.config.ts for notes.
// Merchant + admin share the same palette so they feel like one product.
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          DEFAULT: '#0a1628',
          surface: '#13243d',
          elevated: '#1c3556',
          muted: '#24405f',
        },
        cream: {
          DEFAULT: '#f0f4fa',
          soft: '#dde6f0',
          muted: '#a8bcd5',
          dim: '#6b8baf',
        },
        ink: { DEFAULT: '#0a1628', muted: '#24405f' },
        accent: { DEFAULT: '#3b82f6', soft: '#60a5fa', deep: '#1d4ed8' },
        terracotta: { DEFAULT: '#ef4444', soft: '#fecaca' },
        sage: { DEFAULT: '#34d399', soft: '#a7f3d0' },
      },
      fontFamily: {
        display: ['var(--font-fraunces)', 'Georgia', 'serif'],
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
      },
      letterSpacing: { widest: '0.2em' },
      borderRadius: { '4xl': '32px', '5xl': '40px' },
      backgroundImage: {
        'accent-gradient':
          'linear-gradient(135deg, #3b82f6 0%, #06b6d4 55%, #34d399 100%)',
      },
    },
  },
  plugins: [],
};

export default config;
