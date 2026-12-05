'use client';

import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';

export type ConfirmTone = 'danger' | 'primary' | 'linia' | 'bingo';

export type ConfirmOptions = {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  icon?: ReactNode;
  /** 'dark' per a les pantalles del bingo, 'light' per a l'administració */
  theme?: 'dark' | 'light';
};

type Request = ConfirmOptions & { resolve: (ok: boolean) => void };

const CONFIRM_BTN: Record<ConfirmTone, string> = {
  danger: 'bg-red-600 hover:bg-red-500 text-white shadow-[0_8px_20px_rgba(220,38,38,0.35)]',
  primary: 'bg-[#0070bc] hover:bg-[#0a82d4] text-white shadow-[0_8px_20px_rgba(0,112,188,0.35)]',
  linia: 'prize-btn prize-btn-linia',
  bingo: 'prize-btn prize-btn-bingo',
};

const ICON_BG: Record<ConfirmTone, string> = {
  danger: 'bg-red-500/15 text-red-500',
  primary: 'bg-[#0070bc]/15 text-[#0070bc]',
  linia: 'bg-[#70ae2e]/20',
  bingo: 'bg-[#ef476f]/20',
};

function ConfirmDialog({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancel·lar', tone = 'primary', icon, theme = 'light', onClose }: ConfirmOptions & { onClose: (ok: boolean) => void }) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    // En accions destructives, el focus va a "Cancel·lar" per evitar errors amb l'Enter
    (tone === 'danger' ? cancelRef : confirmRef).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(false);
      } else if (e.key === 'Tab') {
        // mantenir el focus dins del diàleg
        const els = [cancelRef.current, confirmRef.current].filter(Boolean) as HTMLElement[];
        const i = els.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        els[(i + (e.shiftKey ? -1 : 1) + els.length) % els.length]?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose, tone]);

  const dark = theme === 'dark';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" onMouseDown={() => onClose(false)}>
      <div className={`absolute inset-0 dialog-backdrop ${dark ? 'bg-black/60' : 'bg-gray-900/50'} backdrop-blur-sm`} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby={message ? 'confirm-message' : undefined}
        onMouseDown={(e) => e.stopPropagation()}
        className={`dialog-card relative w-full max-w-md rounded-2xl p-6 text-center ${
          dark ? 'bg-[#0f2347] text-white border border-white/15 shadow-[0_25px_60px_rgba(0,0,0,0.6)]' : 'bg-white text-gray-900 shadow-2xl'
        }`}
      >
        {icon && (
          <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full text-3xl ${ICON_BG[tone]}`}>{icon}</div>
        )}
        <h2 id="confirm-title" className="text-xl sm:text-2xl font-bold">
          {title}
        </h2>
        {message && (
          <div id="confirm-message" className={`mt-2 text-sm sm:text-base ${dark ? 'text-white/75' : 'text-gray-600'}`}>
            {message}
          </div>
        )}
        <div className="mt-6 flex flex-col-reverse sm:flex-row gap-2 sm:gap-3">
          <button
            ref={cancelRef}
            onClick={() => onClose(false)}
            className={`flex-1 rounded-full px-5 py-3 text-sm sm:text-base font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              dark ? 'bg-white/10 hover:bg-white/20 focus-visible:ring-white/60 focus-visible:ring-offset-[#0f2347]' : 'bg-gray-100 hover:bg-gray-200 focus-visible:ring-gray-400'
            }`}
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            onClick={() => onClose(true)}
            className={`flex-1 rounded-full px-5 py-3 text-sm sm:text-base font-bold transition-all outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              dark ? 'focus-visible:ring-white/70 focus-visible:ring-offset-[#0f2347]' : 'focus-visible:ring-gray-400'
            } ${CONFIRM_BTN[tone]}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Diàleg de confirmació propi de l'app (en lloc del confirm() del navegador).
 *   const { confirm, dialog } = useConfirm();
 *   if (await confirm({ title: '...' })) { ... }
 *   return <>{...}{dialog}</>;
 */
export function useConfirm() {
  const [request, setRequest] = useState<Request | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setRequest({ ...options, resolve });
      }),
    []
  );

  const close = useCallback(
    (ok: boolean) => {
      request?.resolve(ok);
      setRequest(null);
    },
    [request]
  );

  const dialog = request ? <ConfirmDialog {...request} onClose={close} /> : null;
  return { confirm, dialog, isOpen: request !== null };
}
