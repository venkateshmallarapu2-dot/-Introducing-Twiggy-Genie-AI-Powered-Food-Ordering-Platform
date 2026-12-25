'use client';
import Link from 'next/link';
import { Check, Navigation } from 'lucide-react';
import { FLOW_STEPS, flowIndex } from '../../order/OrderTimeline';

export default function OrderTrackingCard({ data }: { data: any }) {
  const status: string = data?.status ?? 'PLACED';
  const current = flowIndex(status);
  const ci = current >= 0 ? current : 0;
  const orderId: string = data?.id ?? '';
  const enRoute = ['PICKED_UP','ON_THE_WAY','OUT_FOR_DELIVERY','ARRIVING_SOON'].includes(status);

  const headline =
    status === 'ARRIVING_SOON' ? 'Arriving soon!'
    : status === 'DELIVERED' ? 'Delivered ✓'
    : FLOW_STEPS[ci]?.hint ?? status;

  return (
    <div className="glass p-4 w-full max-w-xs rounded-2xl border"
      style={{ borderColor:'var(--border-light)' }}>
      <div className="flex items-center justify-between mb-3">
        <p className="font-semibold text-sm" style={{ color:'var(--text-primary)' }}>
          Order #{orderId.slice(0,8)}
        </p>
        {enRoute && (
          <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full"
            style={{ background:'var(--navy,#14243A)', color:'#FAF8F2' }}>
            <span className="w-1.5 h-1.5 rounded-full inline-block animate-pulse"
              style={{ background:'#C6A76A' }} />
            LIVE
          </span>
        )}
      </div>

      {/* Step flow: node → track → node */}
      <div className="flex items-center">
        {FLOW_STEPS.map((step, i) => {
          const done = i < ci;
          const active = i === ci;
          const Icon = step.icon;
          return (
            <div key={step.key} className="flex items-center flex-1 last:flex-none">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-all duration-500 ${
                  active && ci !== 3 ? 'ring-4' : ''
                }`}
                style={{
                  background: done ? 'var(--navy,#14243A)' : active ? 'var(--bg-page)' : 'var(--bg-subtle)',
                  color: done ? '#FAF8F2' : active ? 'var(--brand-orange)' : 'var(--text-muted)',
                  border: active ? '2px solid var(--brand-orange)' : done ? 'none' : '1.5px solid var(--border-light)',
                  boxShadow: active ? '0 0 0 4px rgba(198,167,106,.2)' : undefined,
                }}>
                {done ? <Check size={13} /> : <Icon size={13} />}
              </div>
              {i < FLOW_STEPS.length - 1 && (
                <div className="flex-1 h-1 rounded-full overflow-hidden mx-1"
                  style={{ background:'var(--bg-subtle)' }}>
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: i + 1 <= ci ? '100%' : '0%',
                      background: 'linear-gradient(90deg,var(--navy,#14243A),var(--brand-orange))',
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs font-semibold mt-2.5" style={{ color:'var(--brand-orange)' }}>
        {headline}
      </p>

      {orderId && (
        <Link href={`/orders/${orderId}/track`}
          className="mt-3 flex items-center justify-center gap-1.5 w-full text-xs font-bold py-2 rounded-xl transition-opacity hover:opacity-90"
          style={{ background:'var(--navy,#14243A)', color:'#FAF8F2' }}>
          <Navigation size={12} />
          {enRoute ? 'Track live on map →' : 'View order →'}
        </Link>
      )}
    </div>
  );
}
