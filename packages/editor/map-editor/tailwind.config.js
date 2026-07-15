/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,ts,tsx,js,jsx}'],
  theme: {
    extend: {
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: 'hsl(var(--card))',
        'card-foreground': 'hsl(var(--card-foreground))',
        cyan: {
          glow: '#22D3EE'
        }
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        glass: '0 8px 32px rgba(0,0,0,0.4)',
        'cyan-glow': '0 0 16px rgba(34,211,238,0.35)'
      },
      backdropBlur: {
        glass: '16px'
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        pulseGlow: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(34,211,238,0.4)' },
          '50%': { boxShadow: '0 0 0 8px rgba(34,211,238,0)' }
        }
      },
      animation: {
        'fade-in': 'fade-in 240ms ease-out',
        'pulse-glow': 'pulseGlow 2s ease-in-out infinite'
      }
    }
  },
  plugins: [require('tailwindcss-animate')]
}
