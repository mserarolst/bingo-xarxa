'use client';

import { useEffect, useRef, useState } from 'react';
import type { CelebrationType, Prize } from '@/types';

type Props = {
  type: CelebrationType;
  /** Regal que s'emporta el guanyador (bingo) */
  prize?: Prize | null;
  /** Reprodueix fanfàrria, petards i veu */
  sound: boolean;
  onDone: () => void;
};

const DURATION: Record<CelebrationType, number> = { linia: 7000, bingo: 11000 };
const TEXT: Record<CelebrationType, { title: string; subtitle: string }> = {
  linia: { title: 'LÍNIA!', subtitle: '🎉 Tenim línia! 🎉' },
  bingo: { title: 'BINGO!', subtitle: '🏆 Felicitats! 🏆' },
};
const CONFETTI_COLORS = ['#ffd166', '#ef476f', '#06d6a0', '#118ab2', '#ffffff', '#70ae2e', '#0070bc', '#ff9f1c', '#c77dff'];

type Confetti = { x: number; y: number; vx: number; vy: number; w: number; h: number; rot: number; vr: number; flip: number; vflip: number; color: string };
type Rocket = { x: number; y: number; vy: number; targetY: number; hue: number };
type Spark = { x: number; y: number; px: number; py: number; vx: number; vy: number; life: number; decay: number; hue: number; light: number; size: number };

// ---------- So (Web Audio, sense fitxers) ----------
function createAudio() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0.35;
  master.connect(ctx.destination);

  const note = (freq: number, start: number, dur: number) => {
    for (const [wave, vol] of [['triangle', 0.6], ['square', 0.12]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = wave;
      o.frequency.value = freq;
      const t = ctx.currentTime + start;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.02);
      g.gain.setValueAtTime(vol, t + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  };

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  const pop = (vol = 0.5) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 600 + Math.random() * 900;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    src.connect(f).connect(g).connect(master);
    src.start(t);
  };

  const fanfare = (type: CelebrationType) => {
    // Do-Mi-Sol-Do... ta-ta-ta-tàaaa
    const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, A5 = 880, F5 = 698.46;
    const seq: [number, number, number][] =
      type === 'bingo'
        ? [[G5, 0, 0.14], [G5, 0.16, 0.14], [G5, 0.32, 0.14], [C6, 0.48, 0.5], [A5, 1.0, 0.16], [C6, 1.18, 0.16], [F5, 1.36, 0.16], [G5, 1.54, 0.16], [C6, 1.72, 1.0], [E5, 1.72, 1.0], [G5, 1.72, 1.0]]
        : [[C5, 0, 0.12], [E5, 0.13, 0.12], [G5, 0.26, 0.12], [C6, 0.39, 0.7], [G5, 0.39, 0.7]];
    for (const [f, s, dur] of seq) note(f, s, dur);
  };

  return { ctx, pop, fanfare };
}

export default function Celebration({ type, prize = null, sound, onDone }: Props) {
  // Amb regal, una mica més de temps perquè es pugui llegir
  const duration = DURATION[type] + (prize ? 3000 : 0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [leaving, setLeaving] = useState(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  // Sortida: fos i avís al pare
  useEffect(() => {
    const t1 = setTimeout(() => setLeaving(true), duration - 700);
    const t2 = setTimeout(() => onDoneRef.current(), duration);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [duration]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    let W = 0, H = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const audio = sound ? createAudio() : null;
    if (audio) {
      audio.fanfare(type);
      if ('speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance(type === 'bingo' ? 'Bingo!' : 'Línia!');
        u.lang = 'ca-ES';
        u.rate = 1;
        u.pitch = 1.2;
        setTimeout(() => {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(u);
        }, type === 'bingo' ? 2600 : 1200);
      }
    }

    const isBingo = type === 'bingo';
    const confetti: Confetti[] = [];
    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];
    const G = () => H * 1.1;

    const addConfetti = (x: number, y: number, vx: number, vy: number) => {
      confetti.push({
        x, y, vx, vy,
        w: 8 + Math.random() * 8,
        h: 5 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 12,
        flip: Math.random() * Math.PI * 2,
        vflip: 4 + Math.random() * 8,
        color: CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0],
      });
    };

    const cannons = (count: number) => {
      for (let i = 0; i < count; i++) {
        const sp = H * (1.0 + Math.random() * 0.7);
        const ang = (Math.PI / 180) * (55 + Math.random() * 30);
        addConfetti(-10, H + 10, Math.cos(ang) * sp * 0.75, -Math.sin(ang) * sp);
        addConfetti(W + 10, H + 10, -Math.cos(ang) * sp * 0.75, -Math.sin(ang) * sp);
      }
    };

    const launch = () => {
      const targetY = H * (0.12 + Math.random() * 0.35);
      const y0 = H + 10;
      rockets.push({
        x: W * (0.1 + Math.random() * 0.8),
        y: y0,
        vy: -Math.sqrt(2 * G() * 0.8 * (y0 - targetY)),
        targetY,
        hue: Math.random() * 360,
      });
    };

    const explode = (r: Rocket) => {
      const n = isBingo ? 110 : 80;
      const ring = Math.random() < 0.3;
      const base = Math.min(W, H) * (0.45 + Math.random() * 0.25);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.1;
        const sp = ring ? base : base * Math.sqrt(Math.random());
        sparks.push({
          x: r.x, y: r.y, px: r.x, py: r.y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 1,
          decay: 0.35 + Math.random() * 0.35,
          hue: (r.hue + (Math.random() - 0.5) * 40 + 360) % 360,
          light: 55 + Math.random() * 25,
          size: 2.2 + Math.random() * 2.2,
        });
      }
      flashes.push({ x: r.x, y: r.y, hue: r.hue, life: 1 });
      audio?.pop(0.35 + Math.random() * 0.3);
    };
    const flashes: { x: number; y: number; hue: number; life: number }[] = [];

    // Inici: dues canonades de confeti
    const density = Math.min(1, Math.max(0.35, W / 1400));
    cannons(Math.round((isBingo ? 140 : 100) * density));
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (isBingo) timers.push(setTimeout(() => cannons(Math.round(100 * density)), 1600));

    const total = duration / 1000;
    const rocketEvery = isBingo ? 0.28 : 0.6;
    let rocketClock = 0.2;
    let t = 0;
    let last = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      t += dt;

      // Llançaments
      if (t < total - 2) {
        rocketClock -= dt;
        if (rocketClock <= 0) {
          launch();
          if (isBingo && Math.random() < 0.4) launch();
          rocketClock = rocketEvery * (0.6 + Math.random() * 0.8);
        }
        if (isBingo) {
          // pluja de confeti des de dalt
          const n = 3 * density;
          for (let i = 0; i < Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); i++) {
            addConfetti(Math.random() * W, -20, (Math.random() - 0.5) * 80, Math.random() * 60);
          }
        }
      }

      ctx.clearRect(0, 0, W, H);

      // Coets
      ctx.globalCompositeOperation = 'lighter';
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        const py = r.y;
        r.vy += G() * 0.8 * dt;
        r.y += r.vy * dt;
        ctx.strokeStyle = `hsla(${r.hue}, 100%, 75%, 0.9)`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(r.x, py + 18);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
        if (r.vy >= 0 || r.y <= r.targetY) {
          explode(r);
          rockets.splice(i, 1);
        }
      }

      // Flaixos de les explosions
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        f.life -= dt * 3;
        if (f.life <= 0) {
          flashes.splice(i, 1);
          continue;
        }
        const rad = Math.min(W, H) * 0.18 * (1.2 - f.life * 0.5);
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
        g.addColorStop(0, `hsla(${f.hue}, 100%, 85%, ${0.55 * f.life})`);
        g.addColorStop(1, `hsla(${f.hue}, 100%, 60%, 0)`);
        ctx.fillStyle = g;
        ctx.fillRect(f.x - rad, f.y - rad, rad * 2, rad * 2);
      }

      // Espurnes
      const drag = Math.pow(0.12, dt);
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.px = s.x;
        s.py = s.y;
        s.vx *= drag;
        s.vy = s.vy * drag + H * 0.35 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= s.decay * dt;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        const flicker = s.life < 0.3 ? (Math.random() < 0.5 ? 0.3 : 1) : 1;
        ctx.strokeStyle = `hsla(${s.hue}, 100%, ${s.light}%, ${s.life * flicker})`;
        ctx.lineWidth = s.size;
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
        if (s.life > 0.5) {
          ctx.fillStyle = `hsla(${s.hue}, 100%, 92%, ${s.life})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Confeti
      ctx.globalCompositeOperation = 'source-over';
      for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i];
        c.vy += G() * 0.55 * dt;
        c.vx *= Math.pow(0.35, dt);
        c.vy *= Math.pow(0.55, dt);
        c.vx += Math.sin(t * 3 + i) * 25 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vr * dt;
        c.flip += c.vflip * dt;
        if (c.y > H + 40 || c.x < -60 || c.x > W + 60) {
          confetti.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.scale(1, Math.cos(c.flip));
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', resize);
      audio?.ctx.close();
    };
  }, [type, sound, duration]);

  const { title, subtitle } = TEXT[type];

  return (
    <div
      className={`celebrate-overlay ${type === 'bingo' ? 'celebrate-shake' : ''} ${leaving ? 'celebrate-leaving' : ''}`}
      onClick={() => onDoneRef.current()}
      role="alert"
      aria-live="assertive"
    >
      <div className="celebrate-flash" />
      <div className={`celebrate-rays celebrate-rays-${type}`} />
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
      <div className="relative text-center px-4 pointer-events-none select-none">
        <h2 className={`celebrate-title celebrate-title-${type}`} aria-label={title}>
          {Array.from(title).map((ch, i) => (
            <span key={i} style={{ ['--d' as string]: `${i * 0.09}s` }} aria-hidden>
              {ch}
            </span>
          ))}
        </h2>
        <p className="celebrate-subtitle">{subtitle}</p>
        {prize && (
          <div className="celebrate-prize mx-auto mt-6 sm:mt-8 flex max-w-xl items-center gap-4 rounded-2xl bg-white/95 p-3 sm:p-4 pr-5 text-left text-gray-900 shadow-[0_20px_60px_rgba(0,0,0,0.5),0_0_40px_rgba(255,209,102,0.45)] ring-4 ring-[#ffd166]">
            <div className="h-20 w-20 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-xl bg-gray-50 flex items-center justify-center">
              {prize.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={prize.imageUrl} alt="" className="h-full w-full object-contain" />
              ) : (
                <span className="text-5xl">🎁</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold uppercase tracking-widest text-[#ef476f]">🎁 Premi</p>
              <p className="text-xl sm:text-3xl font-black leading-tight bg-gradient-to-r from-[#70ae2e] to-[#0070bc] bg-clip-text text-transparent">
                {prize.name}
              </p>
              {prize.sponsor && <p className="mt-1 text-xs sm:text-sm text-gray-600">Patrocinat per {prize.sponsor}</p>}
            </div>
          </div>
        )}
      </div>
      <p className="absolute bottom-4 inset-x-0 text-center text-xs text-white/50">Toca per tancar</p>
    </div>
  );
}
