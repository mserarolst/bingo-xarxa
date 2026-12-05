'use client';

import { useEffect, useRef, useState } from 'react';
import type { Pack } from '@/types';

type Props = {
  /** Tots els packs (null = encara carregant) */
  packs: Pack[] | null;
  /** Ja s'havia cantat bingo abans (premi nou) */
  again?: boolean;
  onCancel: () => void;
  onConfirm: (pack: Pack | null) => void;
};

/** Diàleg per confirmar el bingo i triar quin regal s'emporta el guanyador. */
export default function PrizePickerDialog({ packs, again = false, onCancel, onConfirm }: Props) {
  const available = (packs ?? []).filter((p) => p.available);
  const [selected, setSelected] = useState<string | null>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const selectedPack = available.find((p) => p.id === selected) ?? null;
  const noPrizes = packs !== null && available.length === 0;

  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, []);

  // Fletxes per moure's entre regals
  const onGridKey = (e: React.KeyboardEvent, i: number) => {
    const cols = window.innerWidth >= 640 ? 2 : 1;
    const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    const next = Math.min(available.length - 1, Math.max(0, i + delta));
    cardRefs.current[next]?.focus();
    setSelected(available[next].id);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4" onMouseDown={onCancel}>
      <div className="absolute inset-0 dialog-backdrop bg-black/65 backdrop-blur-sm" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="prize-title"
        onMouseDown={(e) => e.stopPropagation()}
        className="dialog-card relative w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl bg-[#0f2347] text-white border border-white/15 shadow-[0_25px_60px_rgba(0,0,0,0.6)]"
      >
        <div className="px-5 sm:px-6 pt-6 pb-4 text-center border-b border-white/10">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#ef476f]/20 text-3xl">🏆</div>
          <h2 id="prize-title" className="text-xl sm:text-2xl font-bold">
            {again ? 'Tornar a cantar BINGO?' : 'Confirmes BINGO?'}
          </h2>
          <p className="mt-1 text-sm sm:text-base text-white/75">
            {noPrizes ? 'No queda cap regal disponible.' : 'Tria el regal que s’emporta el guanyador. Sortirà a la celebració de totes les pantalles.'}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
          {packs === null ? (
            <div className="py-10 flex justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white" />
            </div>
          ) : noPrizes ? (
            <p className="py-6 text-center text-white/60 text-sm">
              Tots els packs ja s’han guanyat. Pots cantar el bingo igualment, sense regal.
            </p>
          ) : (
            <div role="radiogroup" aria-label="Regals disponibles" className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {available.map((p, i) => {
                const isSel = p.id === selected;
                return (
                  <button
                    key={p.id}
                    ref={(el) => {
                      cardRefs.current[i] = el;
                    }}
                    role="radio"
                    aria-checked={isSel}
                    tabIndex={isSel || (!selected && i === 0) ? 0 : -1}
                    onClick={() => setSelected(p.id)}
                    onDoubleClick={() => onConfirm(p)}
                    onKeyDown={(e) => onGridKey(e, i)}
                    className={`group relative flex items-center gap-3 rounded-xl p-2.5 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                      isSel ? 'bg-[#ffd166]/15 ring-2 ring-[#ffd166] shadow-[0_0_24px_rgba(255,209,102,0.25)]' : 'bg-white/5 hover:bg-white/10 ring-1 ring-white/10'
                    }`}
                  >
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-white flex items-center justify-center">
                      {p.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.imageUrl} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <span className="text-3xl">🎁</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-tight line-clamp-2">{p.name}</p>
                      {p.sponsor && <p className="mt-0.5 text-xs text-white/60 truncate">Patrocinat per {p.sponsor}</p>}
                    </div>
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-all ${
                        isSel ? 'bg-[#ffd166] text-[#3a2a00] scale-100' : 'bg-white/10 text-transparent scale-90'
                      }`}
                      aria-hidden
                    >
                      ✓
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-white/10">
          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3">
            <button
              ref={cancelRef}
              onClick={onCancel}
              className="flex-1 rounded-full px-5 py-3 font-semibold bg-white/10 hover:bg-white/20 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              Cancel·lar
            </button>
            <button
              onClick={() => onConfirm(selectedPack)}
              disabled={!noPrizes && !selectedPack}
              className="prize-btn prize-btn-bingo flex-1 min-w-0 truncate px-5 py-3 disabled:opacity-40 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              {selectedPack ? `🏆 BINGO! · ${selectedPack.name}` : noPrizes ? '🏆 Sí, BINGO!' : 'Tria un regal'}
            </button>
          </div>
          {!noPrizes && packs !== null && (
            <p className="mt-3 text-center">
              <button onClick={() => onConfirm(null)} className="text-xs text-white/50 underline hover:text-white/80">
                Cantar bingo sense regal
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
