import type { Config } from 'tailwindcss';

// Dark navy back-office theme — matches the "Smart Health Companion" reference.
// Deep blue surfaces, bright blue accent, mint-green counterpoint, serif italic
// for display headlines. Token *names* are kept for back-compat with existing
// component classes (`bg-bg`, `text-cream`, `text-accent`, etc.).
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Deep navy surfaces.
        bg: {
          DEFAULT: '#0a1628',  // page bg (radial-gradient in globals.css)
          surface: '#13243d',  // cards
          elevated: '#1c3556',  // hover / lifted
          muted: '#24405f',    // borders / dividers
        },
        // Light text on dark — cool blue-whites.
        cream: {
          DEFAULT: '#f0f4fa',
          soft: '#dde6f0',
          muted: '#a8bcd5',
          dim: '#6b8baf',
        },
        // Inverted (text on bright accent/cream cards).
        ink: { DEFAULT: '#0a1628', muted: '#24405f' },
        // Sky-blue primary brand.
        accent: { DEFAULT: '#3b82f6', soft: '#60a5fa', deep: '#1d4ed8' },
        // Error red.
        terracotta: { DEFAULT: '#ef4444', soft: '#fecaca' },
        // Mint counterpoint — gradient end + success states.
        sage: { DEFAULT: '#34d399', soft: '#a7f3d0' },
      },
      fontFamily: {
        // Serif italic for display headlines (h1-display + italic-accent),
        // Inter for everything else.
        display: ['var(--font-fraunces)', 'Georgia', 'serif'],
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
      },
      letterSpacing: { widest: '0.2em' },
      borderRadius: { '4xl': '32px', '5xl': '40px' },
      backgroundImage: {
        // Reference's "Get Started" CTA gradient: blue → cyan → mint.
        'accent-gradient':
          'linear-gradient(135deg, #3b82f6 0%, #06b6d4 55%, #34d399 100%)',
      },
    },
  },
  plugins: [],
};

export default config;
