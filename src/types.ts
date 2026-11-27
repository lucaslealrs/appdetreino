export type Tipo = 'Normal' | 'Aquecimento' | 'Drop set' | 'Falha';
export const TIPOS: Tipo[] = ['Normal', 'Aquecimento', 'Drop set', 'Falha'];
export const ACADEMIAS = ['Selfit Arena', 'Selfit Nordestão', 'Selfit Antônio Basílio'];
export const DIVISOES = ['Push', 'Pull', 'Legs/Lower', 'Upper', 'Arms/Delts', 'Treino'];
export const GRUPOS = ['Peito', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Quadríceps', 'Posterior', 'Glúteos', 'Panturrilha', 'Abdômen', 'Antebraço'];
export const EQUIPAMENTOS = ['Barra', 'Halter', 'Máquina', 'Polia', 'Smith', 'Peso corporal', 'Outro'];

export interface Exercicio { id: string; nome: string; grupo: string | null; equipamento: string | null }
export interface FichaItem { id?: string; exercicioId: string; ordem: number; series: number; reps: string | null; descanso: number; obs: string | null }
export interface Ficha { id: string; nome: string; divisao: string; ordem: number; obs: string | null; itens: FichaItem[] }
export interface FichaDraft { id?: string; nome: string; divisao: string; ordem: number; itens: FichaItem[] }
export interface Catalog { exercicios: Exercicio[]; fichas: Ficha[] }

export interface SerieHist {
  id: string; // id da página no Notion, ou "local:<uid>" enquanto não sincronizou
  appId: string | null;
  exercicioId: string;
  treinoId: string | null;
  data: string; // YYYY-MM-DD
  n: number;
  carga: number;
  reps: number;
  rpe: number | null;
  tipo: string;
  pr: boolean;
}

export interface SetDraft { uid: string; carga: string; reps: string; rpe: string; tipo: Tipo; feito: boolean }
export interface ExDraft { uid: string; exercicioId: string; nome: string; descanso: number; alvo: string | null; obs: string | null; sets: SetDraft[] }
export interface ActiveWorkout { uid: string; fichaId: string | null; nome: string; divisao: string; inicio: number; exercicios: ExDraft[]; obs: string; academia?: string | null }

export interface SeriePayload { uid: string; exercicioId: string; exercicioNome: string; n: number; carga: number; reps: number; rpe: number | null; tipo: string; pr: boolean }
export interface TreinoPayload { uid: string; data: string; divisao: string; duracaoMin: number; obs?: string; academia?: string | null; peso?: number | null; sets: number; prs: number; series: SeriePayload[]; nome: string }
