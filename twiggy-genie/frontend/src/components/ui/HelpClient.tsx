'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  HelpCircle, ChevronDown, Send, TicketCheck, Headphones, Clock,
} from 'lucide-react';
import { supportApi } from '../../lib/api';
import { SupportTicket } from '../../types';
import { useAuthStore } from '../../store/authStore';

const FAQS: Array<{ q: string; a: string }> = [
  { q: 'How do I track my live order?',
    a: 'Open My Orders → tap "Track live" on any active order. You will see the status stepper, the rider, and the live map page with the restaurant and your delivery location.' },
  { q: 'When will my order arrive?',
    a: 'Every order shows an estimated delivery time on its tracking page. The estimate uses the restaurant prep time plus travel distance, and updates as the status changes.' },
  { q: 'How do I cancel an order?',
    a: 'Go to My Orders → open the order → Cancel. Cancellation is allowed while the order is still PLACED or ACCEPTED. Once food preparation begins the restaurant can no longer accept cancellations.' },
  { q: 'Can I reorder a previous order?',
    a: 'Yes. In My Orders, past orders show a "Reorder" button that puts the same items back into your cart in one tap, subject to restaurant availability and your diet/allergen safety rules.' },
  { q: 'What if an item is missing or incorrect?',
    a: 'Use the "Missing / incorrect food" complaint form below with your Order ID. A support ticket is created and tracked — you can view all your tickets on this page under "My support tickets".' },
  { q: 'How do payments and refunds work?',
    a: 'Payments in this build are simulated (mock) — no real money is charged. Refund requests raised through a ticket are likewise processed in simulation and confirmed back on your ticket.' },
  { q: 'How do I change my diet or allergens?',
    a: 'Settings → Dietary preferences. Items conflicting with your diet or allergens are blocked from your cart automatically at the backend.' },
  { q: 'How do notifications work?',
    a: 'The bell icon in the navbar shows unread updates. You receive notifications when the order is placed, accepted, being prepared, picked up by the rider, and delivered. You can mute categories in Settings.' },
  { q: 'The Genie AI chat asked me to log in — why?',
    a: 'Ordering tools (cart, preview, place order) are tied to your account for safety. Log in and Genie can search restaurants and manage your order end to end.' },
];

const CATEGORY_OPTIONS = [
  { value: 'order_issue', label: 'Order issue' },
  { value: 'payment_refund', label: 'Payment / refund' },
  { value: 'missing_food', label: 'Missing food' },
  { value: 'wrong_food', label: 'Incorrect food' },
  { value: 'delivery_delay', label: 'Delivery delay' },
  { value: 'cancellation', label: 'Cancellation problem' },
  { value: 'other', label: 'Other' },
];

export default function HelpClient() {
  const { token } = useAuthStore();
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  // Ticket form
  const [category, setCategory] = useState('order_issue');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [orderId, setOrderId] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [filing, setFiling] = useState(false);

  // Tickets list
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  // Chat
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatMsgs, setChatMsgs] = useState<Array<{ role: string; content: string }>>([
    { role: 'assistant', content: 'Hi! I am the Twiggy Genie support assistant. Ask me about orders, payments, refunds, cancellations or delivery issues.' },
  ]);
  const [chatBusy, setChatBusy] = useState(false);

  const loadTickets = () => supportApi.listTickets().then(setTickets).catch(() => {});

  useEffect(() => { if (token) loadTickets(); }, [token]);

  const fileTicket = async () => {
    if (!subject.trim() || !message.trim()) {
      toast.error('Subject and message are required');
      return;
    }
    if (!token) { toast.error('Please log in to raise a ticket'); return; }
    setFiling(true);
    try {
      const t = await supportApi.createTicket({
        category, subject, message,
        order_id: orderId.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
      });
      toast.success(`Ticket created (ID ${String(t.id).slice(0, 8)})`);
      setSubject(''); setMessage(''); setOrderId('');
      loadTickets();
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Failed to create ticket');
    }
    setFiling(false);
  };

  const sendChat = async () => {
    const text = chatInput.trim();
    if (!text || chatBusy) return;
    setChatInput('');
    const next = [...chatMsgs, { role: 'user', content: text }];
    setChatMsgs(next);
    setChatBusy(true);
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next }),
      });
      const data = await res.json();
      setChatMsgs([...next, {
        role: 'assistant',
        content: res.ok && data.reply
          ? data.reply
          : 'Support chat is temporarily unavailable. Please raise a ticket below instead.',
      }]);
    } catch {
      setChatMsgs([...next, { role: 'assistant', content: 'Network error — please raise a ticket below instead.' }]);
    }
    setChatBusy(false);
  };

  const section = 'glass border border-border p-6 mb-4';

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-heading mb-1">Help &amp; Support</h1>
      <p className="text-sm text-muted mb-6">We are here to help with orders, payments, refunds and delivery.</p>

      {/* Contact actions */}
      <div className="grid sm:grid-cols-2 gap-3 mb-6">
        <button onClick={() => setChatOpen(o => !o)}
          className="flex items-center gap-3 bg-primary/80 text-white rounded-2xl p-4 hover:bg-primary/90 transition-colors text-left">
          <Headphones size={22} />
          <div>
            <p className="font-semibold text-sm">Chat with support</p>
            <p className="text-xs text-muted">Instant answers to common issues</p>
          </div>
        </button>
        <Link href="/orders"
          className="flex items-center gap-3 bg-surface border border-border rounded-2xl p-4 hover:shadow-sm transition-shadow text-left">
          <TicketCheck size={22} className="text-primary" />
          <div>
            <p className="font-semibold text-sm">My orders</p>
            <p className="text-xs text-muted">Track, reorder, or cancel an order</p>
          </div>
        </Link>
      </div>

      {/* Support chat panel */}
      {chatOpen && (
        <div className="glass border border-border p-4 mb-6">
          <div className="max-h-72 overflow-y-auto space-y-3 mb-3">
            {chatMsgs.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] px-3 py-2 rounded-2xl text-sm ${
                  m.role === 'user' ? 'bg-primary/80 text-white rounded-tr-sm' : 'bg-bg-secondary text-heading rounded-tl-sm'
                }`}>
                  {m.content}
                </div>
              </div>
            ))}
            {chatBusy && <div className="text-xs text-muted px-2">Support assistant is typing...</div>}
          </div>
          <div className="flex gap-2">
            <input value={chatInput} onChange={e => setChatInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') sendChat(); }}
              placeholder="Describe your issue..."
              className="flex-1 px-3 py-2 rounded-full border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
            <button onClick={sendChat} disabled={chatBusy || !chatInput.trim()}
              className="w-9 h-9 rounded-full bg-primary/80 text-white flex items-center justify-center hover:bg-primary/90 disabled:opacity-50">
              <Send size={15} />
            </button>
          </div>
        </div>
      )}

      {/* FAQ */}
      <div className={section}>
        <h2 className="flex items-center gap-2 font-semibold text-heading mb-4">
          <HelpCircle size={17} className="text-primary" /> Frequently asked questions
        </h2>
        <div className="space-y-2">
          {FAQS.map((f, i) => (
            <div key={i} className="border border-border rounded-xl overflow-hidden">
              <button onClick={() => setOpenIdx(openIdx === i ? null : i)}
                className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-bg-secondary/50 transition-colors">
                <span className="text-sm font-medium text-heading">{f.q}</span>
                <ChevronDown size={16} className={`text-muted transition-transform flex-shrink-0 ${openIdx === i ? 'rotate-180' : ''}`} />
              </button>
              {openIdx === i && (
                <p className="px-4 pb-4 pt-1 text-sm text-body leading-relaxed">{f.a}</p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Ticket form */}
      <div className={section}>
        <h2 className="flex items-center gap-2 font-semibold text-heading mb-1">
          <TicketCheck size={17} className="text-primary" /> Raise a support ticket
        </h2>
        <p className="text-xs text-muted mb-4">For refunds, missing/incorrect food, cancellation or delivery issues.</p>

        <div className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <select value={category} onChange={e => setCategory(e.target.value)}
              className="px-4 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-300">
              {CATEGORY_OPTIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <input value={orderId} onChange={e => setOrderId(e.target.value)}
              placeholder="Order ID (optional, from My Orders)"
              className="px-4 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
          </div>
          <input value={subject} onChange={e => setSubject(e.target.value)}
            placeholder="Subject — e.g. Missing side dish in order"
            className="w-full px-4 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
          <textarea value={message} onChange={e => setMessage(e.target.value)} rows={4}
            placeholder="Describe your issue in detail..."
            className="w-full px-4 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 resize-none" />
          <input value={contactEmail} onChange={e => setContactEmail(e.target.value)}
            placeholder="Contact email (optional)"
            className="w-full px-4 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
          <button onClick={fileTicket} disabled={filing}
            className="bg-primary/80 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-primary/90 disabled:opacity-50">
            {filing ? 'Submitting...' : 'Submit ticket'}
          </button>
        </div>
      </div>

      {/* My tickets */}
      <div className={section}>
        <h2 className="flex items-center gap-2 font-semibold text-heading mb-4">
          <Clock size={17} className="text-primary" /> My support tickets
        </h2>
        {!token ? (
          <p className="text-sm text-muted">Log in to view your tickets. <Link href="/login" className="text-primary hover:underline">Login →</Link></p>
        ) : tickets.length === 0 ? (
          <p className="text-sm text-muted">No tickets yet.</p>
        ) : (
          <div className="space-y-2">
            {tickets.map(t => (
              <div key={t.id} className="border border-border rounded-xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-heading truncate">{t.subject}</p>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                    t.status === 'RESOLVED' ? 'bg-[var(--brand-green-light)] text-[var(--brand-green)]' :
                    t.status === 'CLOSED' ? 'bg-bg-secondary text-muted' : 'bg-[var(--bg-subtle)] text-heading'
                  }`}>{t.status}</span>
                </div>
                <p className="text-xs text-muted mt-1 line-clamp-2">{t.message}</p>
                <p className="text-[11px] text-muted mt-1">
                  {new Date(t.created_at).toLocaleString()} • {t.category.replace(/_/g, ' ')}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

