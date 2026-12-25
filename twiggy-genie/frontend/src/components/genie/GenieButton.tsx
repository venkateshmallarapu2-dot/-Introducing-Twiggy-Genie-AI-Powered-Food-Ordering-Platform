'use client';
import { useState, useEffect } from 'react';
import { X, Maximize2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import GenieChat from './GenieChat';

export default function GenieButton() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return (
    <>
      {/* Floating trigger — desktop only; mobile uses the Genie tab in the bottom nav */}
      <button
        onClick={() => setOpen(o => !o)}
        aria-label={open ? 'Close Genie AI' : 'Open Genie AI'}
        className="hidden md:flex fixed bottom-6 right-5 z-50 w-14 h-14 rounded-2xl items-center justify-center transition-all duration-300 hover:scale-105 active:scale-95"
        style={{
          background: open ? 'var(--bg-subtle)' : 'var(--ink)',
          color: open ? 'var(--ink)' : 'var(--text-inverse)',
          border: '1px solid var(--border-strong)',
          boxShadow: open ? 'var(--shadow-md)' : 'var(--shadow-lg)',
        }}>
        {open ? <X size={22} /> : <Sparkles size={22} />}
      </button>

      {/* Chat panel — minimalist B&W scope */}
      {open && (
        <div data-chat=""
          className="hidden md:flex fixed bottom-24 right-5 z-50 w-[390px] max-w-[410px] flex-col overflow-hidden"
          style={{
            maxHeight: 'min(640px, 90vh)',
            background: 'var(--chat-bg)',
            border: '1px solid var(--chat-border)',
            borderRadius: '16px',
            boxShadow: 'var(--shadow-xl)',
          }}>
          <div className="flex justify-end px-4 pt-3">
            <Link href="/chat" onClick={() => setOpen(false)}
              className="flex items-center gap-1 text-xs font-semibold transition-opacity hover:opacity-70"
              style={{ color:'var(--chat-text-2)' }}>
              <Maximize2 size={12} /> Full screen
            </Link>
          </div>
          <GenieChat onClose={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}
