'use client';
/**
 * Clean step-by-step order progress flow.
 * Every backend status maps onto one of four steps; the UI advances from one
 * step to the next with an animated connecting track (Zomato-style flow).
 */
import { Check, Package, ChefHat, Bike, Home, XCircle } from 'lucide-react';
import { OrderStatus } from '../../types';

export interface TimelineEntry { status: string; note?: string; created_at: string; }

export const FLOW_STEPS = [
  { key: 'placed',     label: 'Placed',     hint: 'We received your order',        icon: Package },
  { key: 'preparing',  label: 'Preparing',  hint: 'The restaurant is cooking',     icon: ChefHat },
  { key: 'on_the_way', label: 'On the way', hint: 'Your rider is heading to you',  icon: Bike },
  { key: 'delivered',  label: 'Delivered',  hint: 'Enjoy your meal!',             icon: Home },
] as const;

const STATUS_TO_STEP: Record<string, number> = {
  PLACED: 0, CONFIRMED: 0, ACCEPTED: 0,
  PREPARING: 1, FOOD_READY: 1, RIDER_ASSIGNED: 1,
  PICKED_UP: 2, ON_THE_WAY: 2, OUT_FOR_DELIVERY: 2, ARRIVING_SOON: 2,
  DELIVERED: 3,
};

/** Index of the current flow step (0-3), or -1 for cancelled/rejected. */
export function flowIndex(status: OrderStatus | string): number {
  const idx = STATUS_TO_STEP[String(status)];
  if (typeof idx === 'number') return idx;
  return String(status) === 'CANCELLED' || String(status) === 'REJECTED' ? -1 : 0;
}

function timeForStep(history: TimelineEntry[], step: number): string | null {
  const statuses = Object.keys(STATUS_TO_STEP).filter(s => STATUS_TO_STEP[s] === step);
  for (const st of history) {
    if (statuses.includes(st.status)) return st.created_at;
  }
  return null;
}

const fmtTime = (ts: string) =>
  new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function OrderTimeline({
  status, history, etaMinutes, compact = false,
}: { status: OrderStatus | string; history: TimelineEntry[]; etaMinutes?: number | null; compact?: boolean }) {
  const isCancelled = status === 'CANCELLED' || status === 'REJECTED';
  const current = flowIndex(status);
  const currentStep = current >= 0 ? FLOW_STEPS[current] : null;

  if (isCancelled) {
    return (
      <div className="glass border border-border p-6 flex items-center gap-3 text-red-600 font-semibold">
        <XCircle className="text-red-400" size={22} />
        {status === 'REJECTED' ? 'Order rejected by restaurant' : 'Order cancelled'}
      </div>
    );
  }

  const headline =
    status === 'ARRIVING_SOON' ? 'Arriving soon'
    : status === 'FOOD_READY' ? 'Food is ready for pickup'
    : status === 'PICKED_UP' ? 'Rider picked up your order'
    : status === 'CONFIRMED' || status === 'ACCEPTED' ? 'Order confirmed'
    : currentStep?.hint;

  return (
    <div className={`glass border border-border ${compact ? 'p-4' : 'p-6'}`}>
      {/* Current-step headline */}
      <div className="mb-5">
        <p className={`font-bold ${compact ? 'text-base' : 'text-lg'} text-heading`}>
          {current === 3 ? 'Delivered — enjoy your meal!' : headline}
        </p>
        {current === 2 && etaMinutes != null && status !== 'DELIVERED' && (
          <p className="text-sm text-primary font-semibold mt-0.5">Arriving in ~{etaMinutes} min</p>
        )}
      </div>

      {/* Step flow: node → track → node … */}
      <div className="flex items-start">
        {FLOW_STEPS.map((step, i) => {
          const done = i < current;
          const active = i === current;
          const Icon = step.icon;
          const ts = done || active ? timeForStep(history ?? [], i) : null;
          return (
            <div key={step.key} className="flex-1 flex flex-col items-center relative">
              {i > 0 && (
                <div className="absolute top-[18px] right-1/2 w-full px-1 flex items-center">
                  <div className="h-1 flex-1 rounded-full overflow-hidden bg-bg-secondary">
                    <div
                      className="h-full bg-primary/80 rounded-full transition-all duration-700"
                      style={{ width: i <= current ? '100%' : '0%' }}
                    />
                  </div>
                </div>
              )}
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center z-10 border-2 transition-all duration-500 ${
                  done
                    ? 'bg-primary/80 border-primary text-white'
                    : active
                      ? 'bg-surface border-primary text-primary ring-4 ring-primary/15'
                      : 'bg-surface border-border text-muted'
                } ${active && current !== 3 ? 'animate-pulse' : ''}`}
              >
                {done ? <Check size={16} /> : <Icon size={16} />}
              </div>
              <p className={`mt-2 text-[10px] sm:text-[11px] font-semibold text-center leading-tight ${
                done || active ? 'text-heading' : 'text-muted'
              }`}>
                {step.label}
              </p>
              {ts && <p className="text-[10px] text-muted mt-0.5 tabular-nums">{fmtTime(ts)}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
