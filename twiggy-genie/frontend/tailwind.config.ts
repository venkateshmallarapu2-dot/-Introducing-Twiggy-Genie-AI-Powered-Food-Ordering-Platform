import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Brand = monochrome ink scale
        brand: {
          orange:        'var(--ink)',
          'orange-hover':'var(--ink-2)',
          'orange-light':'var(--bg-subtle)',
          green:         'var(--brand-green)',
          'green-hover':'var(--brand-green-hover)',
          'green-light':'var(--brand-green-light)',
          50:'var(--bg-section)',100:'var(--bg-subtle)',200:'var(--border-light)',300:'var(--border-medium)',
          400:'var(--text-muted)',
          500:'var(--ink)',
          600:'var(--ink-2)',
          700:'var(--text-secondary)',800:'var(--ink-2)',900:'var(--ink)',
        },
        // Semantic
        surface:  { DEFAULT:'var(--card-bg)',  raised:'var(--bg-subtle)' },
        bg:       { DEFAULT:'var(--bg-page)',   secondary:'var(--bg-subtle)' },
        primary:  { DEFAULT:'var(--ink)',        dark:'var(--ink-2)' },
        secondary:{ DEFAULT:'var(--brand-green)', dark:'var(--brand-green-hover)' },
        heading:  'var(--text-primary)',
        body:     'var(--text-secondary)',
        muted:    'var(--text-muted)',
        border:   { DEFAULT:'var(--border-light)', strong:'var(--border-medium)' },
        input:    'var(--input-bg)',
        success:  'var(--brand-green)',
        error:    '#D93636',
      },
      boxShadow: {
        'card':   'var(--shadow-sm)',
        'card-md':'var(--shadow-md)',
        'card-lg':'var(--shadow-lg)',
        'glass':  'var(--shadow-sm)',
        'glass-md':'var(--shadow-md)',
        'glass-lg':'var(--shadow-lg)',
        'orange': 'var(--shadow-orange)',
        'green':  'var(--shadow-green)',
      },
      borderRadius: {
        glass:'12px','glass-sm':'8px','glass-lg':'16px',
        'app-sm':'var(--r-sm)','app-md':'var(--r-md)',
      },
      animation: {
        'fade-in':'fadeIn .2s ease-out',
        'slide-up':'slideUp .25s ease-out',
        'scale-in':'scaleIn .2s cubic-bezier(.34,1.56,.64,1)',
        'page-in':'pageIn .25s ease-out',
      },
      keyframes: {
        fadeIn:  { from:{opacity:'0'},to:{opacity:'1'} },
        slideUp: { from:{opacity:'0',transform:'translateY(10px)'},to:{opacity:'1',transform:'translateY(0)'} },
        scaleIn: { from:{opacity:'0',transform:'scale(.95)'},to:{opacity:'1',transform:'scale(1)'} },
        pageIn:  { from:{opacity:'0',transform:'translateY(8px)'},to:{opacity:'1',transform:'translateY(0)'} },
      },
      fontFamily: {
        sans: ['var(--font-inter)','Inter','system-ui','sans-serif'],
        display: ['var(--font-display)','Manrope','var(--font-inter)','sans-serif'],
      },
      backgroundImage: {
        'gradient-primary':'linear-gradient(135deg,#14243A,#0D1A2E)',
        'app-gradient':    'linear-gradient(135deg,#14243A,#0D1A2E)',
      },
    },
  },
  plugins: [],
};
export default config;
