export interface Pack {
  id: string;
  name: string;
  description: string;
  sponsor: string;
  imageUrl?: string;
  available: boolean;
  order: number;
  createdAt: Date;
}

export interface BingoState {
  /** Boles extretes, en l'ordre en què han sortit (1-90) */
  drawn: number[];
  updatedAt: Date | null;
}
