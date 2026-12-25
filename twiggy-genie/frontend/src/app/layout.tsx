import type { Metadata } from 'next';
import { Inter, Manrope } from 'next/font/google';
import './globals.css';
import { Toaster } from 'react-hot-toast';
import GenieButton from '../components/genie/GenieButton';
import { ThemeProvider } from '../lib/theme';
import BottomNav from '../components/ui/BottomNav';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const manrope = Manrope({ subsets: ['latin'], variable: '--font-display', weight: ['500','600','700','800'] });

export const metadata: Metadata = {
  title: 'GENIE — FOOD, YOUR WAY.',
  description: 'GENIE — premium AI food ordering. Discover & order delicious food with AI assistance from the best restaurants near you.',
  icons: {
    icon: '/logo.svg',
    shortcut: '/logo.svg',
    apple: '/logo.svg',
  },
};

// 1. No theme flash  2. First-time visitors land on /intro once per session
const themeScript = `
(function(){
  try {
    var s = localStorage.getItem('tg_theme');
    var sys = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (s === 'dark' || (!s && sys) || (s === 'system' && sys)) {
      document.documentElement.classList.add('dark');
    }
  } catch(e){}
  try {
    if (!sessionStorage.getItem('tg_intro_seen') &&
        window.location.pathname !== '/intro') {
      window.location.replace('/intro');
    }
  } catch(e){}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${inter.variable} ${manrope.variable} font-sans`}
        style={{ background:'var(--app-bg)', color:'var(--app-text-2)' }}>
        <ThemeProvider>
          <Toaster
            position="top-center"
            toastOptions={{
              style: {
                background: 'var(--card-bg)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-light)',
                borderRadius: '12px',
                fontSize: '0.875rem',
                fontWeight: '500',
                boxShadow: 'var(--shadow-md)',
              },
              duration: 3000,
            }}
          />
          <div className="page-enter min-h-screen">
            {children}
          </div>
          <GenieButton />
          <BottomNav />
        </ThemeProvider>
      </body>
    </html>
  );
}
