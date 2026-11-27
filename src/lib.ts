import type { SerieHist } from './types';

export const uid = () =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

/** Data local no formato YYYY-MM-DD (não UTC). */
export function localDate(d = new Date()) {
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' }) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', opts).replace('.', '');
}

export function fmtDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const z = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${z(m)}:${z(s % 60)}` : `${m}:${z(s % 60)}`;
}

export const fmtKg = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** 1RM estimado (Epley). */
export const e1rm = (carga: number, reps: number) => (reps <= 1 ? carga : carga * (1 + reps / 30));

export const isWork = (tipo: string) => tipo !== 'Aquecimento';

/**
 * PR = a série não é "dominada" por nenhuma série anterior do mesmo exercício,
 * ou seja, nunca antes você fez >= essa carga com >= essas repetições.
 * Só conta se já existe histórico do exercício (a primeira vez não é PR).
 */
export function isPR(prev: { carga: number; reps: number }[], carga: number, reps: number) {
  if (!prev.length || reps <= 0) return false;
  return !prev.some((p) => p.carga >= carga && p.reps >= reps);
}

/** Séries da última sessão anterior de um exercício (antes de `beforeDate`). */
export function lastSession(series: SerieHist[], exercicioId: string, beforeDate: string) {
  let last: string | null = null;
  for (const s of series) {
    if (s.exercicioId === exercicioId && s.data < beforeDate && (!last || s.data > last)) last = s.data;
  }
  if (!last) return [];
  return series
    .filter((s) => s.exercicioId === exercicioId && s.data === last)
    .sort((a, b) => a.n - b.n);
}

export function parseNum(s: string) {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
