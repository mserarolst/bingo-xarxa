'use client';

import { useEffect, useState } from 'react';
import { doc, onSnapshot, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isConfigured } from '@/lib/firebase';
import { BingoState, CelebrationType } from '@/types';

export const TOTAL_BALLS = 90;

const bingoRef = () => doc(db, 'bingo', 'current');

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
          bingo: typeof data?.bingo === 'number' ? data.bingo : null,
          celebration: c && (c.type === 'linia' || c.type === 'bingo') && typeof c.id === 'string' ? { type: c.type, id: c.id } : null,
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

/** Comença una partida nova: buida totes les boles i treu la línia i el bingo. */
export async function resetBingo(): Promise<void> {
  await setDoc(bingoRef(), { drawn: [], updatedAt: serverTimestamp() });
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Canta línia o bingo: ho marca a la partida i llança l'animació a totes les pantalles. */
export async function callCelebration(type: CelebrationType): Promise<void> {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(bingoRef());
    const drawn: number[] = Array.isArray(snap.data()?.drawn) ? snap.data()!.drawn : [];
    tx.set(
      bingoRef(),
      { [type]: drawn.length, celebration: { type, id: makeId() }, updatedAt: serverTimestamp() },
      { merge: true }
    );
  });
}

/** Anul·la una línia o un bingo cantat per error (sense animació). */
export async function cancelCelebration(type: CelebrationType): Promise<void> {
  await setDoc(bingoRef(), { [type]: null, updatedAt: serverTimestamp() }, { merge: true });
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
