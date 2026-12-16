/** @type {import('tailwindcss').Config} */
const mossPalette = {
  50: '#F2EFE2',
  100: '#E5EAE6',
  200: '#CBD5CE',
  300: '#B0C0B5',
  400: '#98AA9D',
  500: '#697C70',
  600: '#586A5F',
  700: '#47574E',
  800: '#37443D',
  900: '#2D3536',
  950: '#1C2223',
};

// Eucalyptus #98AA9D — named 50..950 by lightness ramp
const eucalyptusPalette = {
  50: '#F2EFE2',
  100: '#E5EAE6',
  200: '#CBD5CE',
  300: '#B0C0B5',
  400: '#98AA9D',
  500: '#697C70',
  600: '#586A5F',
  700: '#47574E',
  800: '#37443D',
  900: '#2D3536',
  950: '#1C2223',
};

// Mist #B3C9D6 — named 50..950 by lightness ramp
const mistPalette = {
  50: '#F4F8FA',
  100: '#E5EFF5',
  200: '#CCE0EC',
  300: '#B3C9D6',
  400: '#94B2C4',
  500: '#7498AD',
  600: '#587C91',
  700: '#456274',
  800: '#344A58',
  900: '#2D3536',
  950: '#1C2223',
};

const brandGradient = 'linear-gradient(135deg, #697C70, #526459, #2D3536)';
const readableText = {
  400: 'var(--text-tone-400)',
  500: 'var(--text-tone-500)',
};
const readableBrandText = {
  400: 'var(--text-brand-400)',
  500: 'var(--text-brand-500)',
};

export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['DM Sans', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      fontSize: {
        xs: '0.75rem',
        sm: '0.875rem',
        base: '0.9375rem',
        lg: '1.0625rem',
        xl: '1.25rem',
        '2xl': '1.5rem',
        '3xl': '1.875rem',
        '4xl': '2.5rem',
        '5xl': '3.25rem',
        '6xl': '4rem',
        '7xl': '4.75rem',
        '8xl': '6.25rem',
        '9xl': '8.25rem',
      },
      colors: {
        blue: mossPalette,
        indigo: mossPalette,
        violet: mossPalette,
        purple: mossPalette,
        pink: mossPalette,
        brand: {
          pink: '#98AA9D',
          red: '#697C70',
          amber: '#B3C9D6',
        },
        primary: mossPalette,
        // Semantic tokens backed by CSS variables (see src/styles/index.css)
        canvas: 'var(--bg-canvas)',
        surfaceToken: 'var(--bg-surface)',
        eucalyptus: eucalyptusPalette,
        mist: mistPalette,
        soot: {
          50: '#F2EFE2',
          100: '#E5EAE6',
          200: '#CBD5CE',
          300: '#B0C0B5',
          400: '#98AA9D',
          500: '#697C70',
          600: '#586A5F',
          700: '#47574E',
          800: '#37443D',
          900: '#2D3536',
          950: '#1C2223',
        },
        accent: mistPalette,
        surface: {
          50: '#F2EFE2',
          100: '#E8E4D6',
          200: '#D6D2C4',
          300: '#B3C9D6',
          400: '#98AA9D',
          500: '#697C70',
          600: '#526158',
          700: '#3E4943',
          800: '#2D3536',
          900: '#222829',
          950: '#181D1E',
        },
        void: {
          dark: '#1D2324',
          card1: '#2D3536',
          card2: '#242B2C',
        },
      },
      textColor: {
        slate: readableText,
        gray: readableText,
        surface: readableBrandText,
        blue: readableBrandText,
        indigo: readableBrandText,
        violet: readableBrandText,
        purple: readableBrandText,
        pink: readableBrandText,
        primary: readableBrandText,
        accent: readableBrandText,
      },
      backgroundImage: {
        'brand-gradient': brandGradient,
        'hero-gradient': 'linear-gradient(135deg, rgba(79,70,229,0.22) 0%, #0f172a 55%, rgba(13,148,136,0.22) 100%)',
        'card-gradient': 'linear-gradient(135deg, rgba(17,24,39,0.92), rgba(15,23,42,0.96))',
      },
      animation: {
        'fade-in':      'fadeIn 0.5s ease-in-out',
        'fade-in-up':   'fadeInUp 0.5s ease-out',
        'slide-up':     'slideUp 0.4s ease-out',
        'slide-down':   'slideDown 0.4s ease-out',
        'pulse-slow':   'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'glow-pulse':   'glowPulse 2s ease-in-out infinite',
        'float':        'float 6s ease-in-out infinite',
        'shimmer':      'shimmer 2s linear infinite',
        'spin-slow':    'spin 8s linear infinite',
        'bounce-slow':  'bounce 3s infinite',
      },
      keyframes: {
        fadeIn: {
          '0%':   { opacity: '0' },
          '100%': { opacity: '1' },
        },
        fadeInUp: {
          '0%':   { opacity: '0', transform: 'translateY(24px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideUp: {
          '0%':   { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideDown: {
          '0%':   { opacity: '0', transform: 'translateY(-20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        glowPulse: {
          '0%, 100%': { boxShadow: '0 0 20px rgba(105,124,112,0.28)' },
          '50%':       { boxShadow: '0 0 40px rgba(179,201,214,0.4)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%':       { transform: 'translateY(-12px)' },
        },
        shimmer: {
          '0%':   { backgroundPosition: '-200% center' },
          '100%': { backgroundPosition: '200% center' },
        },
      },
      backdropBlur: {
        xs: '2px',
        '4xl': '72px',
      },
      boxShadow: {
        'brand':         '0 4px 32px rgba(105,124,112,0.22)',
        'brand-lg':      '0 8px 48px rgba(105,124,112,0.32)',
        'brand-sm':      '0 2px 12px rgba(105,124,112,0.18)',
        'glow-pink':     '0 0 40px rgba(152,170,157,0.28)',
        'glow-red':      '0 0 40px rgba(179,201,214,0.28)',
        'card-dark':     '0 8px 32px rgba(0,0,0,0.45), 0 0 0 1px rgba(152,170,157,0.12)',
        'card-glow':     '0 8px 32px rgba(0,0,0,0.45), 0 0 0 1px rgba(105,124,112,0.25)',
        'glass':         '0 8px 32px rgba(45,53,54,0.12), inset 0 1px 0 rgba(242,239,226,0.15)',
      },
    },
  },
  plugins: [],
};
