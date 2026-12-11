'use client';

import { FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { formatEuros, parseEuros, setRaised } from '@/lib/bingo';

type Props = {
  /** Import actual (null = no es mostra a la pantalla) */
  current: number | null;
  theme?: 'dark' | 'light';
};

/** Camp per actualitzar el recompte de diners de La Marató que surt a la pantalla de la quina. */
export default function RaisedEditor({ current, theme = 'light' }: Props) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const dark = theme === 'dark';

  const save = async (amount: number | null) => {
    setSaving(true);
    try {
      await setRaised(amount);
      setValue('');
      toast.success(amount == null ? 'Recompte amagat de la pantalla' : `Recompte actualitzat: ${formatEuros(amount)}`);
    } catch (e) {
      console.error(e);
      toast.error("No s'ha pogut desar el recompte. Revisa la connexió.");
    } finally {
      setSaving(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const amount = parseEuros(value);
    if (amount == null) {
      toast.error('Escriu un import vàlid, per exemple 12.345 o 12.345,50');
      return;
    }
    save(amount);
  };

  return (
    <form onSubmit={onSubmit}>
      <label htmlFor="raised-input" className={`block text-xs uppercase tracking-widest mb-2 ${dark ? 'text-white/60' : 'text-gray-500 font-medium'}`}>
        Recompte de La Marató
      </label>
      <p className={`mb-2 text-sm ${dark ? 'text-white/80' : 'text-gray-700'}`}>
        Ara: <strong className={dark ? 'text-white' : 'text-gray-900'}>{current == null ? 'no es mostra' : formatEuros(current)}</strong>
      </p>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            id="raised-input"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder={current == null ? 'Ex: 12.345' : formatEuros(current).replace(/\s*€/, '')}
            className={`w-full rounded-lg pl-3 pr-8 py-2.5 text-base tabular-nums outline-none focus:ring-2 ${
              dark
                ? 'bg-white/10 text-white placeholder-white/35 border border-white/15 focus:ring-white/50'
                : 'bg-white text-gray-900 placeholder-gray-400 border border-gray-300 focus:ring-gray-900 focus:border-transparent'
            }`}
          />
          <span className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 ${dark ? 'text-white/50' : 'text-gray-400'}`}>€</span>
        </div>
        <button
          type="submit"
          disabled={saving || !value.trim()}
          className={`shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            dark ? 'bg-[#4b66a6] hover:bg-[#5b78bd] text-white' : 'bg-[#4b66a6] hover:bg-[#3e5791] text-white'
          }`}
        >
          {saving ? 'Desant…' : 'Actualitzar'}
        </button>
      </div>
      {current != null && (
        <button
          type="button"
          onClick={() => save(null)}
          disabled={saving}
          className={`mt-2 text-xs underline ${dark ? 'text-white/50 hover:text-white/80' : 'text-gray-500 hover:text-gray-700'}`}
        >
          Amagar el recompte de la pantalla
        </button>
      )}
    </form>
  );
}
