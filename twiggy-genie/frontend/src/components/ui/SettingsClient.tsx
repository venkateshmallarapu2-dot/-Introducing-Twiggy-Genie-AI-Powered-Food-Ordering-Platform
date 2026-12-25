'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  User as UserIcon, Lock, MapPin, Leaf, Languages, BellRing, LogOut,
  Plus, Trash2, Star, Settings as Cog, LocateFixed, Palette,
} from 'lucide-react';
import { settingsApi } from '../../lib/api';
import { SavedAddress, User } from '../../types';
import { useAuthStore } from '../../store/authStore';
import { ThemePicker } from './ThemeToggle';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'dairy', 'gluten', 'egg', 'soy', 'shellfish', 'tree_nut', 'sesame'];

interface AddressForm { label: string; address: string; is_default: boolean; }

export default function SettingsClient() {
  const { token, user, setUser, refreshUser, logout } = useAuthStore();
  const router = useRouter();

  // Profile form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [diet, setDiet] = useState<'veg'|'egg'|'nonveg'|'jain'>('nonveg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  // Addresses
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrForm, setAddrForm] = useState<AddressForm>({ label: '', address: '', is_default: false });
  const [savingAddr, setSavingAddr] = useState(false);
  const [locating, setLocating] = useState(false);

  // Preferences
  const [notifOrder, setNotifOrder] = useState(true);
  const [notifPromo, setNotifPromo] = useState(true);
  const [language, setLanguage] = useState('en');
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    if (!token) return;
    refreshUser();
    settingsApi.listAddresses().then(setAddresses).catch(() => {});
  }, [token]);

  // Sync form when user loads
  useEffect(() => {
    if (!user) return;
    setName(user.name ?? '');
    setPhone(user.phone ?? '');
    setCity(user.city ?? '');
    setDiet(user.diet ?? 'nonveg');
    setAllergens(user.allergens ?? []);
    setNotifOrder(user.notification_order ?? true);
    setNotifPromo(user.notification_promo ?? true);
    setLanguage(user.language ?? 'en');
  }, [user]);

  if (!token) return (
    <div className="max-w-lg mx-auto text-center py-24 px-4">
      <Cog size={44} className="mx-auto text-muted mb-4" />
      <h2 className="text-xl font-semibold text-body mb-2">Login to manage your settings</h2>
      <Link href="/login" className="text-primary font-medium hover:underline">Login now →</Link>
    </div>
  );

  const captureLocation = () => {
    if (!navigator.geolocation) { toast.error('Geolocation not supported by this browser'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const { latitude, longitude } = pos.coords;
        try {
          const updated = await settingsApi.update({ lat: latitude, lng: longitude });
          setUser(updated as User);
          localStorage.setItem('tg_lat', String(latitude));
          localStorage.setItem('tg_lng', String(longitude));
          toast.success('Delivery location saved');
        } catch {
          toast.error('Could not save location');
        }
        setLocating(false);
      },
      () => { toast.error('Location permission denied'); setLocating(false); },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const toggleAllergen = (a: string) =>
    setAllergens(prev => prev.includes(a) ? prev.filter(x => x !== a) : [...prev, a]);

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const updated = await settingsApi.update({ name, phone, city, diet, allergens });
      setUser(updated as User);
      toast.success('Profile updated');
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Failed to save profile');
    }
    setSavingProfile(false);
  };

  const savePassword = async () => {
    setSavingPw(true);
    try {
      await settingsApi.changePassword(currentPw, newPw);
      toast.success('Password changed successfully');
      setCurrentPw(''); setNewPw('');
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Failed to change password');
    }
    setSavingPw(false);
  };

  const savePreferences = async () => {
    setSavingPrefs(true);
    try {
      const updated = await settingsApi.update({
        notification_order: notifOrder,
        notification_promo: notifPromo,
        language,
      });
      setUser(updated as User);
      toast.success('Preferences saved');
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Failed to save preferences');
    }
    setSavingPrefs(false);
  };

  const addAddress = async () => {
    if (!addrForm.label.trim() || !addrForm.address.trim()) {
      toast.error('Label and address are required');
      return;
    }
    setSavingAddr(true);
    try {
      const created = await settingsApi.addAddress(addrForm);
      setAddresses(prev => [created as SavedAddress, ...prev]);
      setAddrForm({ label: '', address: '', is_default: false });
      setShowAddrForm(false);
      toast.success('Address saved');
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Failed to save address');
    }
    setSavingAddr(false);
  };

  const removeAddress = async (id: string) => {
    try {
      await settingsApi.deleteAddress(id);
      setAddresses(prev => prev.filter(a => a.id !== id));
      toast.success('Address removed');
    } catch { toast.error('Failed to remove address'); }
  };

  const makeDefault = async (a: SavedAddress) => {
    try {
      const updated = await settingsApi.updateAddress(a.id, { is_default: true });
      setAddresses(prev => prev.map(x => x.id === a.id ? updated : { ...x, is_default: false }));
      toast.success('Default address updated');
    } catch { toast.error('Failed to set default'); }
  };

  const handleLogout = () => {
    logout();
    router.push('/');
  };

  const section = 'glass rounded-glass p-6 mb-4 animate-fade-in';
  const header = 'flex items-center gap-2 font-semibold text-heading mb-4 text-sm';

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-heading mb-6">Settings</h1>

      {/* Appearance / Theme */}
      <div className={section}>
        <h2 className={header}><Palette size={17} className="text-primary" /> Appearance</h2>
        <p className="text-xs text-muted mb-3">Choose your preferred colour mode. Syncs instantly across all pages.</p>
        <ThemePicker />
      </div>

      {/* Profile */}
      <div className={section}>
        <h2 className={header}><UserIcon size={17} className="text-primary" /> Profile</h2>
        <div className="flex items-center justify-between mb-4">
          <p className="text-xs text-muted">Delivery location used for live tracking maps</p>
          <button onClick={captureLocation} disabled={locating}
            className="flex items-center gap-1.5 text-sm text-primary font-medium hover:text-brand-700">
            <MapPin size={15} /> {locating ? 'Locating…' : 'Use my current location'}
          </button>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-body mb-1">Full name</label>
            <input value={name} onChange={e => setName(e.target.value)}
              className="input-glass" />
          </div>
          <div>
            <label className="block text-sm font-medium text-body mb-1">Phone</label>
            <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 ..."
              className="input-glass" />
          </div>
          <div>
            <label className="block text-sm font-medium text-body mb-1">City</label>
            <select value={city} onChange={e => setCity(e.target.value)}
              className="input-glass">
              <option value="">Select city</option>
              {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-body mb-1">Email</label>
            <input value={user?.email ?? ''} disabled
              className="w-full px-4 py-2.5 rounded-xl border border-border text-sm bg-bg-secondary text-muted" />
          </div>
        </div>
        <button onClick={saveProfile} disabled={savingProfile}
          className="btn-primary mt-4 px-5 py-2.5 text-sm">
          {savingProfile ? 'Saving...' : 'Save profile'}
        </button>
      </div>

      {/* Password */}
      <div className={section}>
        <h2 className={header}><Lock size={17} className="text-primary" /> Change password</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-body mb-1">Current password</label>
            <input type="password" value={currentPw} onChange={e => setCurrentPw(e.target.value)}
              className="input-glass" />
          </div>
          <div>
            <label className="block text-sm font-medium text-body mb-1">New password</label>
            <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)} placeholder="Min 8 characters"
              className="input-glass" />
          </div>
        </div>
        <button onClick={savePassword} disabled={savingPw || !currentPw || !newPw}
          className="mt-4 btn-glass px-5 py-2.5 text-sm font-semibold text-heading">
          {savingPw ? 'Updating...' : 'Update password'}
        </button>
      </div>

      {/* Addresses */}
      <div className={section}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="flex items-center gap-2 font-semibold text-heading"><MapPin size={17} className="text-primary" /> Saved addresses</h2>
          <button onClick={() => setShowAddrForm(v => !v)}
            className="flex items-center gap-1 text-sm text-primary font-medium hover:text-brand-700">
            <Plus size={15} /> Add new
          </button>
        </div>

        {showAddrForm && (
          <div className="bg-brand-50 border border-brand-200 rounded-xl p-4 mb-4 space-y-3">
            <input value={addrForm.label} onChange={e => setAddrForm(f => ({ ...f, label: e.target.value }))}
              placeholder="Label (Home, Office...)"
              className="input-glass" />
            <input value={addrForm.address} onChange={e => setAddrForm(f => ({ ...f, address: e.target.value }))}
              placeholder="Full delivery address"
              className="input-glass" />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm text-body">
                <input type="checkbox" checked={addrForm.is_default}
                  onChange={e => setAddrForm(f => ({ ...f, is_default: e.target.checked }))}
                  className="accent-brand-500 w-4 h-4" />
                Set as default
              </label>
              <div className="flex gap-2">
                <button onClick={() => setShowAddrForm(false)} className="text-sm text-muted px-3 py-1.5">Cancel</button>
                <button onClick={addAddress} disabled={savingAddr}
                  className="btn-primary text-sm px-4 py-1.5">
                  {savingAddr ? 'Saving...' : 'Save address'}
                </button>
              </div>
            </div>
          </div>
        )}

        {addresses.length === 0 ? (
          <p className="text-sm text-muted">No saved addresses yet.</p>
        ) : (
          <div className="space-y-2">
            {addresses.map(a => (
              <div key={a.id} className="flex items-start gap-3 border border-border rounded-xl p-3">
                <MapPin size={16} className="text-primary mt-0.5 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-heading flex items-center gap-2">
                    {a.label}
                    {a.is_default && <span className="text-[10px] bg-brand-100 text-brand-700 px-1.5 py-0.5 rounded-full font-semibold">DEFAULT</span>}
                  </p>
                  <p className="text-xs text-muted mt-0.5 line-clamp-2">{a.address}</p>
                </div>
                {!a.is_default && (
                  <button onClick={() => makeDefault(a)} title="Set as default"
                    className="text-muted hover:text-heading transition-colors">
                    <Star size={15} />
                  </button>
                )}
                <button onClick={() => removeAddress(a.id)} title="Remove"
                  className="text-muted hover:text-red-500 transition-colors">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Diet & allergens */}
      <div className={section}>
        <h2 className={header}><Leaf size={17} className="text-primary" /> Dietary preferences</h2>
        <div className="grid grid-cols-4 gap-2 mb-4">
          {(['nonveg','veg','egg','jain'] as const).map(d => (
            <button key={d} onClick={() => setDiet(d)}
              className={`py-2 rounded-xl text-sm font-medium border transition-colors ${
                diet === d ? 'ag-btn-primary text-white border-primary' : 'border-border text-body hover:border-brand-300'
              }`}>
              {d === 'nonveg' ? 'Non-Veg' : d === 'veg' ? 'Veg' : d === 'egg' ? 'Eggetarian' : 'Jain'}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted mb-2">Allergens — items containing these will be blocked from your cart:</p>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map(a => (
            <button key={a} type="button" onClick={() => toggleAllergen(a)}
              className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                allergens.includes(a) ? 'bg-red-50 border-red-400 text-red-700 font-medium' : 'border-border text-muted'
              }`}>
              {a}
            </button>
          ))}
        </div>
        <button onClick={saveProfile} disabled={savingProfile}
          className="mt-4 ag-btn-primary text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50">
          {savingProfile ? 'Saving...' : 'Save preferences'}
        </button>
      </div>

      {/* Language & notifications */}
      <div className={section}>
        <h2 className={header}><Languages size={17} className="text-primary" /> Language & notifications</h2>
        <div className="mb-4">
          <label className="block text-sm font-medium text-body mb-1">Language</label>
          <select value={language} onChange={e => setLanguage(e.target.value)}
            className="input-glass sm:w-56">
            <option value="en">English</option>
            <option value="te">తెలుగు (Telugu)</option>
            <option value="hi">हिन्दी (Hindi)</option>
          </select>
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm text-body">
            <input type="checkbox" checked={notifOrder} onChange={e => setNotifOrder(e.target.checked)} className="accent-brand-500 w-4 h-4" />
            Order updates (confirmation, preparation, delivery)
          </label>
          <label className="flex items-center gap-2 text-sm text-body">
            <input type="checkbox" checked={notifPromo} onChange={e => setNotifPromo(e.target.checked)} className="accent-brand-500 w-4 h-4" />
            Offers & promotions
          </label>
        </div>
        <button onClick={savePreferences} disabled={savingPrefs}
          className="mt-4 ag-btn-primary text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50">
          {savingPrefs ? 'Saving...' : 'Save preferences'}
        </button>
      </div>

      {/* Logout */}
      <button onClick={handleLogout}
        className="w-full flex items-center justify-center gap-2 glass border border-red-300/50 text-red-500 font-semibold py-3 rounded-glass hover:bg-red-500/10 transition-colors">
        <LogOut size={17} /> Logout
      </button>
      <p className="text-center text-xs text-muted mt-3 flex items-center justify-center gap-1">
        <BellRing size={11} /> Notification delivery respects the preferences above
      </p>
    </div>
  );
}


