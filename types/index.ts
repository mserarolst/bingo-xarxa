export interface Pack {
  id: string;
  name: string;
  description: string;
  /** Ja no es mostra; es manté per als packs antics */
  sponsor?: string;
  imageUrl?: string;
  available: boolean;
  order: number;
  createdAt: Date;
}

export type CelebrationType = 'linia' | 'bingo';

/** Regal (pack) que s'emporta qui canta quina */
export interface Prize {
  id: string;
  name: string;
  imageUrl: string | null;
}

export interface BingoState {
  /** Boles extretes, en l'ordre en què han sortit (1-90) */
  drawn: number[];
  updatedAt: Date | null;
  /** Nombre de boles que havien sortit quan es va cantar línia (null = encara no) */
  linia: number | null;
  /** Nombre de boles que havien sortit quan es va cantar bingo (null = encara no) */
  bingo: number | null;
  /** Regal triat per a l'últim bingo */
  bingoPrize: Prize | null;
  /** Última celebració llançada: quan canvia l'id, totes les pantalles fan l'animació */
  celebration: { type: CelebrationType; id: string; prize: Prize | null } | null;
  /** Diners recaptats per La Marató, en euros (null = no es mostra) */
  raised: number | null;
}
