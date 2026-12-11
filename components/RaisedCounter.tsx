'use client';

import { useEffect, useRef, useState } from 'react';
import { formatEuros } from '@/lib/bingo';

const DURATION = 1800;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Comptador destacat dels diners recaptats per La Marató, amb animació quan puja. */
export default function RaisedCounter({ amount, className = '' }: { amount: number; className?: string }) {
  const [shown, setShown] = useState(amount);
  const [delta, setDelta] = useState<{ value: number; key: number } | null>(null);
  const [bump, setBump] = useState(0);
  const prevRef = useRef(amount);
  const shownRef = useRef(amount);

  useEffect(() => {
    const from = shownRef.current;
    const to = amount;
    const diff = to - prevRef.current;
    prevRef.current = to;
    if (from === to) return;

    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / DURATION);
      const v = k < 1 ? Math.round(from + (to - from) * easeOut(k)) : to;
      shownRef.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame((now) => {
      if (diff > 0) setDelta({ value: diff, key: now });
      setBump((b) => b + 1);
      step(now);
    });
    return () => cancelAnimationFrame(raf);
  }, [amount]);

  return (
    <div key={bump} className={`raised-card ${bump ? 'raised-bump' : ''} relative overflow-hidden rounded-2xl p-4 sm:p-5 ${className}`}>
      <div className="raised-shine" aria-hidden />
      <div className="relative flex items-center justify-between gap-3">
        <p className="text-xs uppercase tracking-widest text-white/75 font-semibold">Recaptat</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/per-la-marato-fosc.png" alt="per La Marató 3Cat" className="h-6 sm:h-7 w-auto" />
      </div>
      <p className="relative mt-1 text-4xl sm:text-5xl font-black tabular-nums tracking-tight raised-amount" aria-live="polite">
        {formatEuros(shown)}
      </p>
      {delta && (
        <span key={delta.key} className="raised-delta absolute right-4 bottom-4 rounded-full bg-[#70ae2e] px-3 py-1 text-sm sm:text-base font-bold text-white shadow-lg">
          +{formatEuros(delta.value)}
        </span>
      )}
    </div>
  );
}
