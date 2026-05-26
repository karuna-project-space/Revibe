/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        // Warm dark surfaces — coffee, not black.
        bg: {
          DEFAULT: '#1a100a',
          surface: '#251812',
          elevated: '#33241b',
          muted: '#3f2d22',
        },
        // Cream family — used for text on dark + for inverted "cream card" surfaces.
        cream: {
          DEFAULT: '#f5ebd8',
          soft: '#ece3cf',
          muted: '#c4b29c',
          dim: '#8a7a68',
        },
        // Ink: dark text used on cream surfaces.
        ink: { DEFAULT: '#1a100a', muted: '#4a3724' },
        // Gold accent — kept for continuity, slightly warmed soft variant.
        accent: { DEFAULT: '#c8a35a', soft: '#e7d6a3', deep: '#8a6b3a' },
        // Occasional CTAs and wellness moments.
        terracotta: { DEFAULT: '#b56439', soft: '#d2865e' },
        sage: { DEFAULT: '#7a8a76', soft: '#a7b29f' },
        // Back-compat aliases for screens still using `text-text` / `text-text-muted`
        text: { DEFAULT: '#f5ebd8', muted: '#c4b29c' },
      },
      fontFamily: {
        display: ['Fraunces_700Bold', 'serif'],
        'display-italic': ['Fraunces_400Italic_opsz72', 'serif'],
        'display-light': ['Fraunces_300Light', 'serif'],
        sans: ['Inter_400Regular', 'System'],
        'sans-medium': ['Inter_500Medium', 'System'],
        'sans-semibold': ['Inter_600SemiBold', 'System'],
      },
      letterSpacing: {
        widest: '0.2em',
      },
      borderRadius: {
        '4xl': '32px',
        '5xl': '40px',
      },
    },
  },
  plugins: [],
};
