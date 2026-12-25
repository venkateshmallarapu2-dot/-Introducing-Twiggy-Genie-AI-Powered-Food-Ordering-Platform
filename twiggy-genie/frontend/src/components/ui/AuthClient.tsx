'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import Image from 'next/image';
import { authApi } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';

const CITIES   = ['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'];
const ALLERGENS= ['peanut','dairy','gluten','egg','soy','shellfish','tree_nut','sesame'];

export default function AuthClient({ mode }: { mode: 'login' | 'register' }) {
  const [form, setForm] = useState({
    email:'', password:'', name:'', phone:'', city:'', diet:'nonveg', allergens:[] as string[]
  });
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const { setAuth, setUser } = useAuthStore();
  const router = useRouter();

  const set = (k: string, v: any) => setForm(f => ({ ...f, [k]:v }));
  const toggleAllergen = (a: string) =>
    set('allergens', form.allergens.includes(a) ? form.allergens.filter(x=>x!==a) : [...form.allergens, a]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = mode === 'login'
        ? await authApi.login({ email:form.email, password:form.password })
        : await authApi.register(form);
      setAuth(data.token, {
        id:data.userId, email:form.email, name:form.name,
        diet:form.diet as any, allergens:form.allergens
      });
      const profile = await authApi.getProfile().catch(() => null);
      if (profile) setUser(profile);
      toast.success(mode==='login' ? 'Welcome back!' : 'Account created!');
      router.push('/');
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Something went wrong');
    }
    setLoading(false);
  };

  return (
    <div className="min-h-[calc(100vh-64px)] flex items-center justify-center px-4 py-12"
      style={{ background:'var(--bg-page)' }}>
      <div className="w-full max-w-md">

        {/* Logo + heading */}
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <Image
              src="/logo.svg"
              alt="GENIE"
              width={76}
              height={76}
              style={{ borderRadius:18, boxShadow:'var(--shadow-md)' }}
            />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight" style={{ color:'var(--text-primary)' }}>
            {mode==='login' ? 'Welcome back' : 'Join GENIE'}
          </h1>
          <p className="text-[11px] font-semibold tracking-[0.3em] mt-1" style={{ color:'var(--text-muted)' }}>
            FOOD, YOUR WAY.
          </p>
          <p className="text-sm mt-2" style={{ color:'var(--text-muted)' }}>
            {mode==='login' ? "Don't have an account? " : 'Already have one? '}
            <Link href={mode==='login' ? '/register' : '/login'}
              className="font-semibold hover:underline" style={{ color:'var(--ink)' }}>
              {mode==='login' ? 'Sign up' : 'Login'}
            </Link>
          </p>
        </div>

        {/* Form card */}
        <div className="tg-card p-8 space-y-4">
          {mode==='register' && (
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color:'var(--text-secondary)' }}>Full Name</label>
              <input required value={form.name} onChange={e => set('name', e.target.value)}
                placeholder="Your name" className="tg-input" />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color:'var(--text-secondary)' }}>Email</label>
            <input required type="email" value={form.email} onChange={e => set('email', e.target.value)}
              placeholder="you@example.com" className="tg-input" />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color:'var(--text-secondary)' }}>Password</label>
            <div className="relative">
              <input required type={showPw ? 'text' : 'password'} value={form.password}
                onChange={e => set('password', e.target.value)}
                placeholder="Min 8 characters" minLength={8} className="tg-input pr-10" />
              <button type="button" onClick={() => setShowPw(s => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2"
                style={{ color:'var(--text-muted)' }}>
                {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {mode==='register' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color:'var(--text-secondary)' }}>City</label>
                  <select value={form.city} onChange={e => set('city', e.target.value)} className="tg-input">
                    <option value="">Select city</option>
                    {CITIES.map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color:'var(--text-secondary)' }}>Diet</label>
                  <select value={form.diet} onChange={e => set('diet', e.target.value)} className="tg-input">
                    <option value="nonveg">Non-Veg</option>
                    <option value="veg">Vegetarian</option>
                    <option value="egg">Eggetarian</option>
                    <option value="jain">Jain</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-2" style={{ color:'var(--text-secondary)' }}>Allergens</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map(a => (
                    <button key={a} type="button" onClick={() => toggleAllergen(a)}
                      className="text-xs px-2.5 py-1 rounded-full border transition-all"
                      style={form.allergens.includes(a) ? {
                        background:'var(--brand-orange-light)',
                        borderColor:'var(--brand-orange)',
                        color:'var(--brand-orange)',
                        fontWeight:600,
                      } : {
                        background:'transparent',
                        borderColor:'var(--border-medium)',
                        color:'var(--text-muted)',
                      }}>
                      {a}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <button type="submit" disabled={loading} onClick={handleSubmit}
            className="tg-btn-primary w-full py-3 mt-2 flex items-center justify-center gap-2">
            {loading
              ? <><Loader2 size={16} className="animate-spin" /> Please wait…</>
              : mode==='login' ? 'Login' : 'Create Account'
            }
          </button>
        </div>
      </div>
    </div>
  );
}
