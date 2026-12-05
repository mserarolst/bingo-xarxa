'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import BingoDrum3D from '@/components/BingoDrum3D';
import Celebration from '@/components/Celebration';
import { useConfirm } from '@/components/ConfirmDialog';
import PrizePickerDialog from '@/components/PrizePickerDialog';
import {
  TOTAL_BALLS,
  ballColor,
  PrizeUnavailableError,
  callCelebration,
  cancelCelebration,
  drawNextBall,
  resetBingo,
  undoLastBall,
  useBingo,
  usePacks,
} from '@/lib/bingo';
import type { BingoState, CelebrationType, Pack } from '@/types';

type Props = {
  /** Mostra els controls per treure boles (pàgina del presentador). */
  presenter?: boolean;
};

function Ball({ n, size = 'md', pulse = false }: { n: number; size?: 'sm' | 'md' | 'lg'; pulse?: boolean }) {
  const dims = size === 'lg' ? 'w-16 h-16 text-2xl' : size === 'md' ? 'w-11 h-11 text-base' : 'w-full aspect-square text-[0.7rem] sm:text-sm';
  return (
    <div
      className={`${dims} ${pulse ? 'bingo-pulse' : ''} rounded-full flex items-center justify-center font-black shrink-0 relative`}
      style={{
        background: `radial-gradient(circle at 32% 28%, #ffffffcc 0 8%, ${ballColor(n)} 38%, color-mix(in srgb, ${ballColor(n)} 60%, black) 100%)`,
        boxShadow: '0 3px 8px rgba(0,0,0,0.35), inset 0 -3px 6px rgba(0,0,0,0.25)',
      }}
    >
      <span className="bg-white text-gray-900 rounded-full w-[62%] h-[62%] flex items-center justify-center leading-none">
        {n}
      </span>
    </div>
  );
}

export default function BingoLiveView({ presenter = false }: Props) {
  const { state, error } = useBingo();
  const drawn = state?.drawn ?? [];
  const [revealed, setRevealed] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [voice, setVoice] = useState(false);
  const voiceRef = useRef(voice);
  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);

  // Celebracions: quan canvia l'id a Firestore, totes les pantalles fan la festa.
  // La primera lectura només es memoritza, perquè qui entra tard no vegi una festa antiga.
  const [seenCelebration, setSeenCelebration] = useState<string | null | undefined>(undefined);
  const [celebration, setCelebration] = useState<NonNullable<BingoState["celebration"]> | null>(null);
  const [party, setParty] = useState(0);
  const celebrationId = state?.celebration?.id ?? null;
  if (state && seenCelebration !== celebrationId) {
    if (seenCelebration !== undefined && state.celebration) {
      setCelebration(state.celebration);
      setParty((p) => p + 1);
    }
    setSeenCelebration(celebrationId);
  }

  const visible = drawn.slice(0, revealed);
  const visibleSet = new Set(visible);
  const last = visible.length ? visible[visible.length - 1] : null;
  const recent = visible.slice(-6, -1).reverse();
  const finished = drawn.length >= TOTAL_BALLS;

  const handleReveal = useCallback((n: number) => {
    if (voiceRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(`El ${n}`);
      u.lang = 'ca-ES';
      u.rate = 0.9;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    }
  }, []);

  const busy = drawing || animating;
  const { confirm, dialog, isOpen: confirmOpen } = useConfirm();
  const packs = usePacks(presenter);
  const [pickingPrize, setPickingPrize] = useState(false);
  const dialogOpen = confirmOpen || pickingPrize;
  const drawingRef = useRef(false);

  const handleDraw = useCallback(async () => {
    if (busy || finished || drawingRef.current) return;
    drawingRef.current = true;
    setDrawing(true);
    try {
      const n = await drawNextBall();
      if (n == null) toast.info('Ja han sortit totes les boles!');
    } catch (e) {
      console.error(e);
      toast.error("No s'ha pogut treure la bola. Revisa la connexió.");
    } finally {
      drawingRef.current = false;
      setDrawing(false);
    }
  }, [busy, finished]);

  const handleUndo = async () => {
    if (!drawn.length) return;
    const ok = await confirm({
      theme: 'dark',
      tone: 'danger',
      icon: '↶',
      title: "Desfer l'última bola?",
      message: (
        <>
          Es retirarà la bola <strong className="text-white">{drawn[drawn.length - 1]}</strong> del tauler a totes les pantalles.
        </>
      ),
      confirmLabel: 'Sí, desfer',
    });
    if (!ok) return;
    try {
      await undoLastBall();
    } catch (e) {
      console.error(e);
      toast.error("No s'ha pogut desfer.");
    }
  };

  const handleCall = async (type: CelebrationType) => {
    if (type === 'bingo') {
      setPickingPrize(true);
      return;
    }
    const name = type === 'linia' ? 'LÍNIA' : 'BINGO';
    const already = type === 'linia' ? state?.linia != null : state?.bingo != null;
    const ok = await confirm({
      theme: 'dark',
      tone: type,
      icon: type === 'linia' ? '🎉' : '🏆',
      title: already ? `Tornar a cantar ${name}?` : `Confirmes ${name}?`,
      message: already
        ? `Ja s'havia cantat ${name.toLowerCase()}. Si és un premi nou, sortirà la celebració a totes les pantalles.`
        : 'Sortirà la celebració a totes les pantalles.',
      confirmLabel: type === 'linia' ? '🎉 Sí, LÍNIA!' : '🏆 Sí, BINGO!',
    });
    if (!ok) return;
    try {
      await callCelebration(type);
    } catch (e) {
      console.error(e);
      toast.error(`No s'ha pogut cantar ${name.toLowerCase()}. Revisa la connexió i les regles de Firestore.`);
    }
  };

  const handleBingoConfirmed = async (pack: Pack | null) => {
    setPickingPrize(false);
    try {
      await callCelebration('bingo', pack);
    } catch (e) {
      console.error(e);
      if (e instanceof PrizeUnavailableError) {
        toast.error('Aquest regal ja no està disponible. Tria’n un altre.');
        setPickingPrize(true);
      } else {
        toast.error("No s'ha pogut cantar bingo. Revisa la connexió i les regles de Firestore.");
      }
    }
  };

  const handleCancelCall = async (type: CelebrationType) => {
    const name = type === 'linia' ? 'la línia' : 'el bingo';
    const ok = await confirm({
      theme: 'dark',
      tone: 'danger',
      icon: '✕',
      title: `Anul·lar ${name}?`,
      message:
        type === 'bingo' && state?.bingoPrize
          ? `Per exemple, si el cartró no era correcte. El regal «${state.bingoPrize.name}» tornarà a estar disponible.`
          : 'Per exemple, si el cartró no era correcte. No sortirà cap animació.',
      confirmLabel: 'Anul·lar',
      cancelLabel: 'Mantenir',
    });
    if (!ok) return;
    try {
      await cancelCelebration(type);
    } catch (e) {
      console.error(e);
      toast.error("No s'ha pogut anul·lar.");
    }
  };

  const handleReset = async () => {
    const ok = await confirm({
      theme: 'dark',
      tone: 'danger',
      icon: '🔄',
      title: 'Començar una partida nova?',
      message: "Es buidaran totes les boles extretes i s'esborraran la línia i el bingo. No es pot desfer.",
      confirmLabel: 'Partida nova',
    });
    if (!ok) return;
    try {
      await resetBingo();
      toast.success('Partida nova preparada');
    } catch (e) {
      console.error(e);
      toast.error("No s'ha pogut reiniciar.");
    }
  };

  // Tecla espai / Enter per treure bola (presentador)
  useEffect(() => {
    if (!presenter || dialogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      // evita que l'Espai també "cliqui" el botó que tingui el focus
      e.preventDefault();
      if (!e.repeat) handleDraw();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presenter, handleDraw, dialogOpen]);

  return (
    <main className="min-h-screen bingo-stage text-white flex flex-col">
      {/* Capçalera */}
      <header className="px-4 py-3 sm:py-4 flex items-center justify-between gap-3 border-b border-white/10 bg-black/20 backdrop-blur">
        <div className="flex items-center gap-3 min-w-0">
          <img src="/fedac_xarxa-color.jpg" alt="Fedac Xarxa" className="hidden sm:block h-11 w-auto rounded bg-white p-1" />
          <img src="/Marato-tv3-logo.jpg" alt="La Marató de TV3" className="hidden md:block h-10 w-auto rounded bg-white p-1" />
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-bold leading-tight truncate">Bingo Solidari</h1>
            <p className="text-xs sm:text-sm text-white/70 flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
              </span>
              En directe {presenter && '· Mode presentador'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setVoice((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${voice ? 'bg-white text-gray-900' : 'bg-white/10 hover:bg-white/20'}`}
            title="Llegir en veu alta cada bola i fer sonar la música de línia i bingo"
          >
            {voice ? '🔊 So' : '🔇 So'}
          </button>
          <Link href={presenter ? '/admin' : '/'} className="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium bg-white/10 hover:bg-white/20 transition-colors">
            ← Tornar
          </Link>
        </div>
      </header>

      {error ? (
        <div className="m-6 max-w-xl mx-auto bg-white text-gray-800 rounded-lg p-6 text-center">
          <h2 className="text-xl font-semibold text-red-600 mb-2">Error</h2>
          <p className="text-sm">{error}</p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col xl:flex-row gap-4 p-3 sm:p-4">
          {/* Escena 3D */}
          <section className="relative flex-1 min-h-[52vh] xl:min-h-0 rounded-2xl overflow-hidden border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent">
            {/* Només es munta quan ja tenim l'estat real, perquè les boles que ja havien sortit no s'animin en entrar */}
            {state && (
              <BingoDrum3D
                drawn={drawn}
                onRevealedCountChange={setRevealed}
                onReveal={handleReveal}
                onBusyChange={setAnimating}
                party={party}
                className="absolute inset-0"
              />
            )}
            <div className="absolute top-3 left-3 sm:top-4 sm:left-4 pointer-events-none">
              <p className="text-xs uppercase tracking-widest text-white/60">Boles</p>
              <p className="text-2xl sm:text-3xl font-black tabular-nums">
                {visible.length}
                <span className="text-white/40 text-lg sm:text-xl">/{TOTAL_BALLS}</span>
              </p>
              <div className="mt-2 flex flex-col items-start gap-1.5">
                {state?.linia != null && (
                  <span className="bingo-pop inline-flex items-center gap-1.5 rounded-full bg-[#70ae2e] px-3 py-1 text-xs sm:text-sm font-bold text-white shadow-lg">
                    🎉 Línia <span className="font-medium text-white/80">· {state.linia} boles</span>
                  </span>
                )}
                {state?.bingo != null && (
                  <span className="bingo-pop inline-flex items-center gap-1.5 rounded-full bg-[#ef476f] px-3 py-1 text-xs sm:text-sm font-bold text-white shadow-lg">
                    🏆 Bingo <span className="font-medium text-white/80">· {state.bingo} boles</span>
                    {state.bingoPrize && <span className="font-medium text-white/90 max-w-[14rem] truncate">· 🎁 {state.bingoPrize.name}</span>}
                  </span>
                )}
              </div>
            </div>
            {last != null && (
              <div className="absolute top-3 right-3 sm:top-4 sm:right-4 text-right pointer-events-none">
                <p className="text-xs uppercase tracking-widest text-white/60">Última bola</p>
                <p key={last} className="text-5xl sm:text-6xl font-black tabular-nums bingo-pop drop-shadow-[0_0_20px_rgba(255,210,100,0.6)]">
                  {last}
                </p>
              </div>
            )}
            {state && drawn.length === 0 && (
              <div className="absolute inset-x-0 bottom-6 text-center pointer-events-none">
                <p className="inline-block bg-black/40 backdrop-blur px-4 py-2 rounded-full text-sm sm:text-base text-white/90">
                  {presenter ? 'Prem el botó per treure la primera bola' : 'La partida començarà aviat…'}
                </p>
              </div>
            )}
            {!state && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-white" />
              </div>
            )}

          </section>

          {/* Tauler */}
          <aside className="xl:w-[440px] flex flex-col gap-4">
            {presenter && (
              <div className="rounded-2xl border border-white/10 bg-black/25 p-3 sm:p-4 flex flex-col items-center gap-2">
                <button
                  onClick={handleDraw}
                  disabled={busy || finished || !state}
                  className="bingo-draw-btn w-full py-4 sm:py-5 rounded-full text-xl sm:text-2xl font-black tracking-wide disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {finished ? 'Totes les boles han sortit' : busy ? 'Traient bola…' : '🎱 Treure bola'}
                </button>
                <p className="text-xs text-white/60">o prem la tecla Espai</p>
              </div>
            )}

            {presenter && (
              <div className="rounded-2xl border border-white/10 bg-black/25 p-3 sm:p-4">
                <p className="text-xs uppercase tracking-widest text-white/60 mb-3">Premis</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleCall('linia')}
                    disabled={!state || !drawn.length}
                    className="prize-btn prize-btn-linia py-3 sm:py-4 text-lg sm:text-xl disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    🎉 LÍNIA!
                  </button>
                  <button
                    onClick={() => handleCall('bingo')}
                    disabled={!state || !drawn.length}
                    className="prize-btn prize-btn-bingo py-3 sm:py-4 text-lg sm:text-xl disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    🏆 BINGO!
                  </button>
                </div>
                {(state?.linia != null || state?.bingo != null) && (
                  <div className="mt-3 space-y-1.5 text-sm">
                    {state?.linia != null && (
                      <p className="flex items-center justify-between gap-2 text-white/80">
                        <span>✓ Línia cantada amb {state.linia} boles</span>
                        <button onClick={() => handleCancelCall('linia')} className="text-xs underline text-white/60 hover:text-white">
                          Anul·lar
                        </button>
                      </p>
                    )}
                    {state?.bingo != null && (
                      <p className="flex items-center justify-between gap-2 text-white/80">
                        <span className="min-w-0">
                          ✓ Bingo cantat amb {state.bingo} boles
                          {state.bingoPrize && <span className="block text-xs text-white/60 truncate">🎁 {state.bingoPrize.name}</span>}
                        </span>
                        <button onClick={() => handleCancelCall('bingo')} className="text-xs underline text-white/60 hover:text-white">
                          Anul·lar
                        </button>
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="rounded-2xl border border-white/10 bg-black/25 p-3 sm:p-4">
              <p className="text-xs uppercase tracking-widest text-white/60 mb-2">Boles anteriors</p>
              <div className="flex gap-2 min-h-11">
                {recent.length === 0 ? (
                  <p className="text-sm text-white/40 self-center">—</p>
                ) : (
                  recent.map((n, i) => (
                    <div key={n} style={{ opacity: 1 - i * 0.14 }}>
                      <Ball n={n} />
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/25 p-3 sm:p-4">
              <p className="text-xs uppercase tracking-widest text-white/60 mb-3">Tauler</p>
              <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
                {Array.from({ length: TOTAL_BALLS }, (_, i) => i + 1).map((n) =>
                  visibleSet.has(n) ? (
                    <div key={n} className="bingo-pop">
                      <Ball n={n} size="sm" pulse={n === last} />
                    </div>
                  ) : (
                    <div
                      key={n}
                      className="aspect-square rounded-full flex items-center justify-center text-[0.7rem] sm:text-sm font-semibold text-white/30 border border-white/10"
                    >
                      {n}
                    </div>
                  )
                )}
              </div>
            </div>

            {presenter && (
              <div className="rounded-2xl border border-white/10 bg-black/25 p-3 sm:p-4 flex flex-wrap gap-2">
                <button
                  onClick={handleUndo}
                  disabled={!drawn.length || busy}
                  className="flex-1 px-4 py-2 rounded-lg text-sm font-medium bg-white/10 hover:bg-white/20 disabled:opacity-40 transition-colors"
                >
                  ↶ Desfer última bola
                </button>
                <button
                  onClick={handleReset}
                  disabled={busy}
                  className="flex-1 px-4 py-2 rounded-lg text-sm font-medium bg-red-500/80 hover:bg-red-500 disabled:opacity-40 transition-colors"
                >
                  Partida nova
                </button>
                <p className="w-full text-xs text-white/50">
                  Pantalla pública per als jugadors: <Link href="/bingo" className="underline" target="_blank">/bingo</Link>
                </p>
              </div>
            )}
          </aside>
        </div>
      )}

      {dialog}
      {pickingPrize && (
        <PrizePickerDialog
          packs={packs}
          again={state?.bingo != null}
          onCancel={() => setPickingPrize(false)}
          onConfirm={handleBingoConfirmed}
        />
      )}

      {celebration && (
        <Celebration
          key={celebration.id}
          type={celebration.type}
          prize={celebration.prize}
          sound={voice}
          onDone={() => setCelebration(null)}
        />
      )}
    </main>
  );
}
