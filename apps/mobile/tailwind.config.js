/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        // Cool deep-navy surfaces — a fitness/wellness dark blue, not black.
        bg: {
          DEFAULT: '#0b1626',
          surface: '#13243b',
          elevated: '#1c3350',
          muted: '#24405f',
        },
        // Light family — text on dark + inverted bright ("cream") card surfaces.
        // Names kept for continuity; values are now cool blue-whites.
        cream: {
          DEFAULT: '#eaf2fb',
          soft: '#d8e6f3',
          muted: '#9fb4cb',
          dim: '#647a93',
        },
        // Ink: dark navy text used on bright surfaces.
        ink: { DEFAULT: '#0b1626', muted: '#3a5170' },
        // Sky-blue accent — the primary brand colour.
        accent: { DEFAULT: '#4a9eff', soft: '#9fccff', deep: '#2b6fc4' },
        // Warm orange counterpoint (macros, CTAs). Name kept for back-compat.
        terracotta: { DEFAULT: '#f97316', soft: '#fb923c' },
        // Mint/teal wellness accent. Name kept for back-compat.
        sage: { DEFAULT: '#5eb89a', soft: '#86d0b6' },
        // Back-compat aliases for screens still using `text-text` / `text-text-muted`
        text: { DEFAULT: '#eaf2fb', muted: '#9fb4cb' },
      },
      fontFamily: {
        // All-sans (Inter). Display tokens map to heavier weights.
        display: ['Inter_700Bold', 'System'],
        'display-italic': ['Inter_500Medium', 'System'],
        'display-light': ['Inter_300Light', 'System'],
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
