'use client';
import { Sun, Moon, Monitor } from 'lucide-react';
import { useTheme, ThemeMode } from '../../lib/theme';

const OPTIONS: { mode: ThemeMode; icon: React.FC<any>; label: string }[] = [
  { mode:'light',  icon:Sun,     label:'Light' },
  { mode:'dark',   icon:Moon,    label:'Dark' },
  { mode:'system', icon:Monitor, label:'System' },
];

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { mode, setMode } = useTheme();
  const cycle = () => { const i = OPTIONS.findIndex(o => o.mode === mode); setMode(OPTIONS[(i+1) % OPTIONS.length].mode); };
  const cur = OPTIONS.find(o => o.mode === mode) ?? OPTIONS[0];
  const Icon = cur.icon;
  return (
    <button onClick={cycle} title={`Theme: ${cur.label}`}
      className={`p-2 rounded-xl transition-all hover:bg-[var(--app-orange-muted)] ${className}`}>
      <Icon size={16} style={{ color:'var(--app-text-2)' }} />
    </button>
  );
}

export function ThemePicker() {
  const { mode, setMode } = useTheme();
  return (
    <div className="inline-flex p-1 gap-1 rounded-2xl"
      style={{ background:'var(--app-surface-2)', border:'1px solid var(--app-border)' }}>
      {OPTIONS.map(({ mode:m, icon:Icon, label }) => (
        <button key={m} onClick={() => setMode(m)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all"
          style={mode===m ? {
            background:'var(--app-gradient)', color:'var(--text-inverse)',
            boxShadow:'var(--shadow-sm)',
          } : { color:'var(--app-text-3)' }}>
          <Icon size={12} /> {label}
        </button>
      ))}
    </div>
  );
}
