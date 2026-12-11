'use client';

import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isConfigured } from '@/lib/firebase';
import { BingoState, CelebrationType, Pack, Prize } from '@/types';

export const TOTAL_BALLS = 90;

const bingoRef = () => doc(db, 'bingo', 'current');
const packRef = (id: string) => doc(db, 'packs', id);

function parsePrize(p: unknown): Prize | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.name !== 'string') return null;
  return {
    id: o.id,
    name: o.name,
    imageUrl: typeof o.imageUrl === 'string' && o.imageUrl ? o.imageUrl : null,
  };
}

/** Subscripció en temps real a l'estat del bingo (sense refrescar la pàgina). */
export function useBingo() {
  const [state, setState] = useState<BingoState | null>(null);
  const [error, setError] = useState<string | null>(
    isConfigured && db ? null : "Firebase no està configurat. Configura les variables d'entorn al fitxer .env.local"
  );

  useEffect(() => {
    if (!isConfigured || !db) return;
    const unsubscribe = onSnapshot(
      bingoRef(),
      (snap) => {
        const data = snap.data();
        const c = data?.celebration;
        setState({
          drawn: Array.isArray(data?.drawn) ? (data.drawn as number[]) : [],
          updatedAt: data?.updatedAt?.toDate?.() ?? null,
          linia: typeof data?.linia === 'number' ? data.linia : null,
          raised: typeof data?.raised === 'number' && Number.isFinite(data.raised) ? data.raised : null,
          bingo: typeof data?.bingo === 'number' ? data.bingo : null,
          bingoPrize: parsePrize(data?.bingoPrize),
          celebration:
            c && (c.type === 'linia' || c.type === 'bingo') && typeof c.id === 'string'
              ? { type: c.type, id: c.id, prize: parsePrize(c.prize) }
              : null,
        });
      },
      (err) => {
        console.error('Error carregant el bingo:', err);
        setError('Error connectant amb la base de dades. Revisa les regles de Firestore per a la col·lecció "bingo".');
      }
    );
    return () => unsubscribe();
  }, []);

  return { state, error };
}

function randomIndex(max: number) {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

/**
 * Treu la següent bola a l'atzar. Es fa amb una transacció perquè dos clics
 * simultanis (o dos presentadors) no puguin treure la mateixa bola.
 * Retorna el número extret, o null si ja han sortit totes.
 */
export async function drawNextBall(): Promise<number | null> {
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(bingoRef());
    const drawn: number[] = Array.isArray(snap.data()?.drawn) ? snap.data()!.drawn : [];
    const remaining: number[] = [];
    for (let n = 1; n <= TOTAL_BALLS; n++) if (!drawn.includes(n)) remaining.push(n);
    if (remaining.length === 0) return null;
    const next = remaining[randomIndex(remaining.length)];
    tx.set(bingoRef(), { drawn: [...drawn, next], updatedAt: serverTimestamp() }, { merge: true });
    return next;
  });
}

/** Desfà l'última bola (per si s'ha premut el botó per error). */
export async function undoLastBall(): Promise<void> {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(bingoRef());
    const drawn: number[] = Array.isArray(snap.data()?.drawn) ? snap.data()!.drawn : [];
    if (drawn.length === 0) return;
    tx.set(bingoRef(), { drawn: drawn.slice(0, -1), updatedAt: serverTimestamp() }, { merge: true });
  });
}

/** Comença una partida nova: buida totes les boles i treu la línia i la quina (el recompte de diners es manté). */
export async function resetBingo(): Promise<void> {
  // merge: el recompte de diners de La Marató es manté entre partides
  await setDoc(
    bingoRef(),
    { drawn: [], linia: null, bingo: null, bingoPrize: null, celebration: null, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Error quan el regal triat ja l'ha guanyat algú altre (o s'ha esborrat). */
export class PrizeUnavailableError extends Error {}

/**
 * Canta línia o bingo: ho marca a la partida i llança l'animació a totes les pantalles.
 * Per al bingo es pot indicar el regal: el pack queda marcat com a guanyat en la mateixa operació.
 */
export async function callCelebration(type: CelebrationType, prizePack?: Pack | null): Promise<void> {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(bingoRef());
    let prize: Prize | null = null;
    if (type === 'bingo' && prizePack) {
      const p = await tx.get(packRef(prizePack.id));
      if (!p.exists() || p.data().available === false) throw new PrizeUnavailableError();
      prize = { id: prizePack.id, name: prizePack.name, imageUrl: prizePack.imageUrl || null };
    }
    const drawn: number[] = Array.isArray(snap.data()?.drawn) ? snap.data()!.drawn : [];
    tx.set(
      bingoRef(),
      {
        [type]: drawn.length,
        ...(type === 'bingo' ? { bingoPrize: prize } : {}),
        celebration: { type, id: makeId(), prize },
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    if (prize) tx.update(packRef(prize.id), { available: false });
  });
}

/** Anul·la una línia o un bingo cantat per error (sense animació). Si el bingo tenia regal, el pack torna a estar disponible. */
export async function cancelCelebration(type: CelebrationType): Promise<void> {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(bingoRef());
    const prize = type === 'bingo' ? parsePrize(snap.data()?.bingoPrize) : null;
    const packSnap = prize ? await tx.get(packRef(prize.id)) : null;
    tx.set(
      bingoRef(),
      { [type]: null, ...(type === 'bingo' ? { bingoPrize: null } : {}), updatedAt: serverTimestamp() },
      { merge: true }
    );
    if (prize && packSnap?.exists()) tx.update(packRef(prize.id), { available: true });
  });
}

/** Actualitza els diners recaptats per La Marató (null = amagar el recompte). */
export async function setRaised(amount: number | null): Promise<void> {
  await setDoc(bingoRef(), { raised: amount, updatedAt: serverTimestamp() }, { merge: true });
}

/** Format en euros a la catalana: 12.345 € o 12.345,50 € */
export function formatEuros(n: number): string {
  return new Intl.NumberFormat('ca-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
    useGrouping: 'always' as unknown as boolean,
  }).format(n);
}

/**
 * Llegeix un import escrit a mà: accepta "1234", "1.234", "1234,50", "1.234,50", "1234.50" i "1.234 €".
 * Retorna null si no és un número vàlid.
 */
export function parseEuros(text: string): number | null {
  let t = text.replace(/[€\s]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n <= 100_000_000 ? n : null;
}

/** Packs de regals en temps real (per triar el regal del bingo). */
export function usePacks(enabled = true) {
  const [packs, setPacks] = useState<Pack[] | null>(null);
  useEffect(() => {
    if (!enabled || !isConfigured || !db) return;
    const q = query(collection(db, 'packs'), orderBy('order', 'asc'));
    return onSnapshot(
      q,
      (snap) => setPacks(snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: d.data().createdAt?.toDate?.() ?? new Date() }) as Pack)),
      (err) => console.error('Error carregant packs:', err)
    );
  }, [enabled]);
  return packs;
}

/** Color de la bola segons la desena. */
export const BALL_COLORS = [
  '#e63946', // 1-9
  '#f4a261', // 10-19
  '#e9c46a', // 20-29
  '#70ae2e', // 30-39
  '#2a9d8f', // 40-49
  '#0070bc', // 50-59
  '#6a4c93', // 60-69
  '#d63384', // 70-79
  '#ff6b35', // 80-90
];

export function ballColor(n: number) {
  return BALL_COLORS[Math.min(8, Math.floor(n / 10))];
}
