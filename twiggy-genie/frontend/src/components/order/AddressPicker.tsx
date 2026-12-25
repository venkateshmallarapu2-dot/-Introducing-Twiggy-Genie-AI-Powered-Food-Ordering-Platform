'use client';
/**
 * Delivery address picker + confirmation form.
 *  - "Detect my location": browser GPS fixes the pin exactly.
 *  - Map pin can also be dragged / the map clicked to pick the spot manually.
 *    Renders Google Maps when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is set,
 *    OpenStreetMap (Leaflet) otherwise — identical behavior either way.
 *  - Reverse geocoding prefills house number / street / area.
 *  - Customer completes house no., street, area, landmark, contact number,
 *    then confirms — validated before the address is accepted for ordering.
 */
import { useEffect, useRef, useState } from 'react';
import { LocateFixed, MapPin, Check, Loader2, AlertTriangle } from 'lucide-react';

declare global {
  interface Window { google?: any; __tgAddrMapsLoading?: boolean; }
}

export interface DeliveryAddress {
  house_number: string;
  street: string;
  area: string;
  landmark: string;
  contact_phone: string;
  dest_lat: number;
  dest_lng: number;
}

const PHONE_RE = /^(\+91[\s-]?)?[6-9]\d{9}$/;

function loadGoogleMaps(): Promise<boolean> {
  return new Promise(resolve => {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!key) return resolve(false);
    if (window.google?.maps) return resolve(true);
    if (window.__tgAddrMapsLoading) {
      const wait = () => window.google?.maps ? resolve(true) : setTimeout(wait, 200);
      return wait();
    }
    window.__tgAddrMapsLoading = true;
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${key}&v=weekly`;
    s.async = true;
    s.onload = () => resolve(!!window.google?.maps);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

interface ReverseGeo {
  house_number?: string; street?: string; area?: string; landmark?: string;
}

async function reverseGeocode(lat: number, lng: number): Promise<ReverseGeo> {
  // Google Geocoder when available, Nominatim (OSM) otherwise — one request per pin move.
  try {
    if (window.google?.maps) {
      const geocoder = new window.google.maps.Geocoder();
      const res = await geocoder.geocode({ location: { lat, lng } });
      const comps: any[] = res?.results?.[0]?.address_components ?? [];
      const part = (t: string) => comps.find(c => c.types?.includes(t))?.long_name;
      return {
        house_number: part('street_number') ?? part('premise'),
        street: part('route') ?? part('street_address'),
        area: part('sublocality') ?? part('neighborhood') ?? part('locality'),
        landmark: part('landmark') ?? part('point_of_interest'),
      };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const resp = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
      { signal: ctrl.signal, headers: { Accept: 'application/json' } }
    );
    clearTimeout(timer);
    if (!resp.ok) return {};
    const j = await resp.json();
    const a = j?.address ?? {};
    return {
      house_number: a.house_number ?? a.building,
      street: a.road ?? a.pedestrian,
      area: a.suburb ?? a.neighbourhood ?? a.village ?? a.city_district ?? a.city ?? a.town,
      landmark: a.tourism ?? a.locality,
    };
  } catch { return {}; }
}

export default function AddressPicker({
  initial, onCancel, onConfirm,
}: {
  initial?: Partial<DeliveryAddress>;
  onCancel?: () => void;
  onConfirm: (addr: DeliveryAddress) => void;
}) {
  const [form, setForm] = useState<DeliveryAddress>({
    house_number: initial?.house_number ?? '',
    street: initial?.street ?? '',
    area: initial?.area ?? '',
    landmark: initial?.landmark ?? '',
    contact_phone: initial?.contact_phone ?? '',
    dest_lat: Number(initial?.dest_lat ?? 0) || 0,
    dest_lng: Number(initial?.dest_lng ?? 0) || 0,
  });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(
    Number(initial?.dest_lat) ? { lat: Number(initial?.dest_lat), lng: Number(initial?.dest_lng) } : null
  );
  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [touched, setTouched] = useState(false);

  const divRef = useRef<HTMLDivElement>(null);
  const mapsRef = useRef<any>({ inited: false, map: null, L: null, marker: null, engine: null });

  // ── Reverse geocode on pin change ─────────────────────────────────────────
  useEffect(() => {
    if (!pin) return;
    setGeocoding(true);
    let alive = true;
    reverseGeocode(pin.lat, pin.lng).then(g => {
      if (!alive) return;
      setForm(f => ({
        ...f,
        house_number: f.house_number || g.house_number || '',
        street: f.street || g.street || '',
        area: f.area || g.area || '',
        landmark: f.landmark || g.landmark || '',
      }));
      setGeocoding(false);
    });
    return () => { alive = false; };
  }, [pin?.lat, pin?.lng]);

  // ── Init map once a pin target exists ─────────────────────────────────────
  useEffect(() => {
    if (mapsRef.current.inited || !divRef.current || !pin) return;
    mapsRef.current.inited = true;
    (async () => {
      const googleOk = await loadGoogleMaps();
      if (googleOk) {
        const g = window.google;
        const map = new g.maps.Map(divRef.current, {
          center: pin, zoom: 16, streetViewControl: false, mapTypeControl: false,
        });
        const marker = new g.maps.Marker({ position: pin, map, draggable: true, title: 'Delivery address' });
        marker.addListener('dragend', () => {
          const p = marker.getPosition();
          setPin({ lat: p.lat(), lng: p.lng() });
        });
        map.addListener('click', (e: any) => {
          const p = e.latLng;
          marker.setPosition(p);
          setPin({ lat: p.lat(), lng: p.lng() });
        });
        mapsRef.current.engine = 'google';
        mapsRef.current.map = map; mapsRef.current.marker = marker;
      } else {
        const mod: any = await import('leaflet');
        const L = mod.default ?? mod;
        await import('leaflet/dist/leaflet.css');
        const map = L.map(divRef.current).setView([pin.lat, pin.lng], 16);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(map);
        const marker = L.marker([pin.lat, pin.lng], { draggable: true }).addTo(map);
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          setPin({ lat: p.lat, lng: p.lng });
        });
        map.on('click', (e: any) => {
          marker.setLatLng([e.latlng.lat, e.latlng.lng]);
          setPin({ lat: e.latlng.lat, lng: e.latlng.lng });
        });
        mapsRef.current.engine = 'leaflet';
        mapsRef.current.L = L;
        mapsRef.current.map = map; mapsRef.current.marker = marker;
      }
    })().catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin?.lat, pin?.lng]);

  // Keep map centered on the pin when GPS fixes it
  useEffect(() => {
    if (!pin || !mapsRef.current.map || !mapsRef.current.marker) return;
    if (mapsRef.current.engine === 'google') {
      mapsRef.current.marker.setPosition(pin);
      mapsRef.current.map.panTo(pin);
    } else {
      mapsRef.current.marker.setLatLng([pin.lat, pin.lng]);
      mapsRef.current.map.panTo([pin.lat, pin.lng]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin?.lat, pin?.lng]);

  const detectGps = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const set = (k: keyof DeliveryAddress) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  const errors = {
    pin: !pin ? 'Choose your delivery location on the map or use GPS' : '',
    house_number: form.house_number.trim() ? '' : 'House / flat number is required',
    street: form.street.trim() ? '' : 'Street is required',
    area: form.area.trim() ? '' : 'Area is required',
    contact_phone: PHONE_RE.test(form.contact_phone.replace(/[\s-]/g, '')) ? '' : 'Enter a valid 10-digit contact number',
  };
  const valid = !errors.pin && !errors.house_number && !errors.street && !errors.area && !errors.contact_phone;

  const confirm = () => {
    setTouched(true);
    if (!pin) {
      if (!navigator.geolocation) return;
      // Nudge: open the pin flow if the customer never set a location
      return;
    }
    if (!valid) return;
    onConfirm({
      house_number: form.house_number.trim(),
      street: form.street.trim(),
      area: form.area.trim(),
      landmark: form.landmark.trim(),
      contact_phone: form.contact_phone.replace(/[\s-]/g, '').replace(/^\+91/, ''),
      dest_lat: pin.lat,
      dest_lng: pin.lng,
    });
  };

  const missingCount = [
    !pin && 'map pin',
    touched && errors.house_number && 'house number',
    touched && errors.street && 'street',
    touched && errors.area && 'area',
    touched && errors.contact_phone && 'contact number',
  ].filter(Boolean) as string[];

  const field = (key: keyof DeliveryAddress, label: string, placeholder: string, opts?: { type?: string }) => (
    <div>
      <label className="block text-xs font-semibold text-heading mb-1">{label}</label>
      <input
        value={String(form[key] ?? '')}
        onChange={set(key)}
        type={opts?.type ?? 'text'}
        placeholder={placeholder}
        className={`w-full px-3 py-2 rounded-xl border text-sm text-body bg-input focus:outline-none focus:ring-2 focus:ring-brand-300 ${
          touched && (errors as any)[key] ? 'border-red-300 bg-red-50' : 'border-border'
        }`}
      />
      {touched && (errors as any)[key] && (
        <p className="text-[11px] text-red-500 mt-1">{(errors as any)[key]}</p>
      )}
    </div>
  );

  return (
    <div className="glass border border-border rounded-2xl overflow-hidden">
      {/* Map */}
      <div className="relative">
        <div ref={divRef} className="w-full bg-bg-secondary" style={{ height: 260 }} />
        {!pin && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-bg-secondary/95 gap-3 px-6 text-center">
            <MapPin size={28} className="text-primary" />
            <p className="text-sm text-body font-medium">Set your delivery location</p>
            <button onClick={detectGps} disabled={locating}
              className="flex items-center gap-2 bg-primary/85 text-white text-sm font-semibold px-5 py-2.5 rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-60">
              {locating ? <Loader2 size={15} className="animate-spin" /> : <LocateFixed size={15} />}
              {locating ? 'Detecting…' : 'Use my current location'}
            </button>
            <p className="text-[11px] text-muted">Or set the pin manually below, then drag it to your exact spot.</p>
            <button onClick={() => {
              const lat = parseFloat(localStorage.getItem('tg_lat') ?? '');
              const lng = parseFloat(localStorage.getItem('tg_lng') ?? '');
              setPin(!isNaN(lat) && !isNaN(lng) ? { lat, lng } : { lat: 12.9716, lng: 77.5946 });
            }}
              className="text-xs font-semibold text-primary hover:underline">
              Set pin manually
            </button>
          </div>
        )}
        {pin && (
          <div className="absolute top-2 left-2 flex gap-2">
            <button onClick={detectGps} disabled={locating}
              className="flex items-center gap-1.5 bg-surface border border-border text-xs font-semibold text-body px-3 py-1.5 rounded-full shadow-card hover:bg-bg-secondary disabled:opacity-60">
              {locating ? <Loader2 size={13} className="animate-spin" /> : <LocateFixed size={13} />}
              {locating ? 'Detecting…' : 'Use GPS'}
            </button>
            <span className="bg-surface border border-border text-[10px] text-muted px-2.5 py-1.5 rounded-full shadow-card font-mono tabular-nums">
              {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
            </span>
            {geocoding && <span className="bg-surface border border-border text-[10px] text-muted px-2.5 py-1.5 rounded-full shadow-card">Locating address…</span>}
          </div>
        )}
      </div>

      {/* Address form */}
      <div className="p-5 space-y-3 bg-surface">
        <div className="grid grid-cols-2 gap-3">
          {field('house_number', 'House / Flat / Door No.', 'e.g. 12B')}
          {field('street', 'Street', 'e.g. 5th Main Road')}
          {field('area', 'Area / Locality', 'e.g. Indiranagar')}
          {field('landmark', 'Landmark (optional)', 'e.g. Near Metro Gate 2')}
        </div>
        {field('contact_phone', 'Contact number', '10-digit mobile number', { type: 'tel' })}

        {/* Validation summary — always visible after the first confirm attempt */}
        {touched && missingCount.length > 0 && (
          <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-[11px] text-red-600">
            <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
            <span>Please complete: {missingCount.join(', ')} — then confirm your address.</span>
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button onClick={confirm}
            className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-bold text-white
                       bg-primary/85 hover:bg-primary/90 active:bg-primary transition-colors">
            <Check size={16} /> Confirm delivery address
          </button>
          {onCancel && (
            <button onClick={onCancel}
              className="px-4 py-3 rounded-xl text-sm font-semibold text-muted border border-border hover:bg-bg-secondary">
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
