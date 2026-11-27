import { get, set } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import type { ActiveWorkout, Catalog, Exercicio, Ficha, FichaDraft, SerieHist, TreinoPayload } from './types';
import { isPR, isWork, localDate, parseNum, uid } from './lib';
import { stopRest } from './timer';
import { ApiError, httpBackend, mcpBackend, type Backend } from './backend';

// ---------------- estado global ----------------

export interface State {
  ready: boolean;
  catalog: Catalog | null;
  series: SerieHist[];
  seriesSince: string | null;
  pending: TreinoPayload[];
  active: ActiveWorkout | null;
  syncing: boolean;
  error: string | null;
  lastSync: number | null;
  /** Resumo do último treino finalizado (tela de parabéns). */
  summary: TreinoPayload | null;
  /** Dias com treino no ano atual (Registro de Exercícios), para a meta anual. */
  dias: string[];
}

let state: State = {
  ready: false,
  catalog: null,
  series: [],
  seriesSince: null,
  pending: [],
  active: null,
  syncing: false,
  error: null,
  lastSync: null,
  summary: null,
  dias: [],
};
const listeners = new Set<() => void>();

function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  // persiste o que precisa sobreviver a recarregar a página
  if ('catalog' in patch) safeSet('catalog', state.catalog);
  if ('series' in patch) safeSet('series', state.series);
  if ('seriesSince' in patch) safeSet('seriesSince', state.seriesSince);
  if ('pending' in patch) safeSet('pending', state.pending);
  if ('active' in patch) safeSet('active', state.active);
  if ('lastSync' in patch) safeSet('lastSync', state.lastSync);
  if ('dias' in patch) safeSet('dias', state.dias);
}

function safeSet(key: string, value: unknown) {
  set(key, value).catch((e) => console.warn('IndexedDB', key, e));
}

export const getState = () => state;
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => sel(state),
  );
}

export async function init() {
  const keys = ['catalog', 'series', 'seriesSince', 'pending', 'active', 'lastSync', 'dias'] as const;
  const vals = await Promise.all(keys.map((k) => get(k).catch(() => undefined)));
  const loaded: Partial<State> = {};
  keys.forEach((k, i) => {
    if (vals[i] !== undefined) (loaded as any)[k] = vals[i];
  });
  await pickBackend();
  state = { ...state, ...loaded, ready: true };
  listeners.forEach((l) => l());
  if (backend.kind === 'mcp' || getKey()) void sync({ catalog: true, full: !state.seriesSince });
  window.addEventListener('online', () => void sync());
}

// ---------------- API ----------------

export const getKey = () => {
  try {
    return localStorage.getItem('appKey') ?? '';
  } catch {
    return '';
  }
};
export const setKey = (k: string) => {
  try {
    localStorage.setItem('appKey', k);
  } catch {
    /* sem storage */
  }
};

let backend: Backend = httpBackend(getKey);
export const backendKind = () => backend.kind;

/** Dentro do Claude, usa a conexão do Notion do próprio usuário (sem chave nem servidor). */
async function pickBackend() {
  const use = (window as any).claude?.use;
  if (typeof use !== 'function') return;
  try {
    const mcp = await use('mcp');
    if (mcp) backend = mcpBackend(mcp);
  } catch {
    /* fica no HTTP */
  }
}

export async function testKey(key: string) {
  const old = getKey();
  setKey(key);
  try {
    await backend.catalog();
    return true;
  } catch (e) {
    setKey(old);
    throw e;
  }
}

// ---------------- sincronização ----------------

let syncPromise: Promise<void> | null = null;

export function sync(opts: { catalog?: boolean; full?: boolean } = {}) {
  if (syncPromise) return syncPromise;
  syncPromise = (async () => {
    if (backend.kind === 'http' && !getKey()) return;
    setState({ syncing: true, error: null });
    try {
      // 1) envia treinos pendentes (na ordem)
      for (const t of [...state.pending]) {
        await backend.saveTreino(t);
        setState({ pending: state.pending.filter((p) => p.uid !== t.uid) });
      }
      // 2) catálogo
      if (opts.catalog || !state.catalog) {
        setState({ catalog: await backend.catalog() });
        try {
          const ano = new Date().getFullYear();
          const remotos = await backend.diasTreino(ano);
          const locais = state.pending.map((p) => p.data).filter((d) => d.startsWith(String(ano)));
          setState({ dias: [...new Set([...remotos, ...locais])].sort() });
        } catch (e) {
          console.warn('dias', e);
        }
      }
      // 3) histórico incremental (com 2 min de folga para relógios diferentes)
      const since = opts.full || !state.seriesSince
        ? null
        : new Date(Date.parse(state.seriesSince) - 120_000).toISOString();
      const { series, now } = await backend.series(since);
      const byId = new Map<string, SerieHist>();
      if (since) for (const s of state.series) byId.set(s.id, s);
      for (const s of series) byId.set(s.id, s);
      // remove cópias locais que já chegaram ao Notion
      const remote = new Set(series.map((s) => s.appId).filter(Boolean));
      const pendingIds = new Set(state.pending.flatMap((t) => t.series.map((s) => s.uid)));
      for (const [id, s] of byId) {
        if (id.startsWith('local:') && (remote.has(s.appId) || !pendingIds.has(s.appId!))) byId.delete(id);
      }
      // mantém séries locais ainda pendentes
      for (const s of state.series) if (s.id.startsWith('local:') && pendingIds.has(s.appId!)) byId.set(s.id, s);
      setState({ series: [...byId.values()], seriesSince: now, lastSync: Date.now() });
    } catch (e: any) {
      const offline = !navigator.onLine || (e instanceof TypeError && !(e instanceof ApiError));
      setState({
        error: offline ? 'Sem conexão — os dados ficam salvos no aparelho.' : e.message,
      });
    } finally {
      setState({ syncing: false });
      syncPromise = null;
    }
  })();
  return syncPromise;
}

export async function createExercicio(e: Omit<Exercicio, 'id'>) {
  const novo = await backend.createExercicio(e);
  const cat = state.catalog ?? { exercicios: [], fichas: [] };
  setState({
    catalog: {
      ...cat,
      exercicios: [...cat.exercicios, novo].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    },
  });
  return novo;
}

// ---------------- treino ativo ----------------

const ultimaAcademia = () => {
  try {
    return localStorage.getItem('academia');
  } catch {
    return null;
  }
};
export function setAcademia(a: string | null) {
  try {
    if (a) localStorage.setItem('academia', a);
  } catch {
    /* ok */
  }
  updateActive((w) => ({ ...w, academia: a }));
}

export function startWorkout(fichaId: string | null, divisao = 'Treino') {
  const cat = state.catalog;
  const ficha = cat?.fichas.find((f) => f.id === fichaId) ?? null;
  const exById = new Map(cat?.exercicios.map((e) => [e.id, e]));
  const w: ActiveWorkout = {
    uid: uid(),
    fichaId,
    nome: ficha?.nome ?? 'Treino livre',
    divisao: ficha?.divisao ?? divisao,
    inicio: Date.now(),
    obs: '',
    academia: ultimaAcademia(),
    exercicios: (ficha?.itens ?? [])
      .filter((it) => exById.has(it.exercicioId))
      .map((it) => ({
        uid: uid(),
        exercicioId: it.exercicioId,
        nome: exById.get(it.exercicioId)!.nome,
        descanso: it.descanso,
        alvo: `${it.series}×${it.reps ?? '?'}`,
        obs: it.obs,
        sets: Array.from({ length: Math.max(1, it.series) }, () => newSet()),
      })),
  };
  setState({ active: w, summary: null });
}

export const newSet = () => ({ uid: uid(), carga: '', reps: '', rpe: '', tipo: 'Normal' as const, feito: false });

export function updateActive(fn: (w: ActiveWorkout) => ActiveWorkout) {
  if (state.active) setState({ active: fn(state.active) });
}

export function cancelWorkout() {
  stopRest();
  setState({ active: null });
}

/** Fecha o treino: calcula PRs, guarda localmente e envia ao Notion. */
export function finishWorkout(extra: { peso?: number | null } = {}) {
  const w = state.active;
  if (!w) return;
  const data = localDate(new Date(w.inicio));
  const hist = state.series.filter((s) => s.data < data && isWork(s.tipo));
  const series: TreinoPayload['series'] = [];
  let prs = 0;

  for (const ex of w.exercicios) {
    const prev = hist.filter((s) => s.exercicioId === ex.exercicioId);
    const temHistorico = prev.length > 0;
    const vistos = prev.map((s) => ({ carga: s.carga, reps: s.reps }));
    let n = 0;
    for (const s of ex.sets) {
      if (!s.feito) continue;
      const carga = parseNum(s.carga) || 0;
      const reps = parseNum(s.reps);
      if (!(reps > 0)) continue;
      const rpe = parseNum(s.rpe);
      const trabalho = isWork(s.tipo);
      const pr = trabalho && temHistorico && isPR(vistos, carga, reps);
      if (trabalho) vistos.push({ carga, reps });
      if (pr) prs++;
      series.push({
        uid: s.uid,
        exercicioId: ex.exercicioId,
        exercicioNome: ex.nome,
        n: ++n,
        carga,
        reps,
        rpe: Number.isFinite(rpe) ? rpe : null,
        tipo: s.tipo,
        pr,
      });
    }
  }

  const payload: TreinoPayload = {
    uid: w.uid,
    nome: w.nome,
    data,
    divisao: w.divisao,
    duracaoMin: Math.max(1, Math.round((Date.now() - w.inicio) / 60000)),
    obs: w.obs.trim() || undefined,
    academia: w.academia ?? null,
    peso: extra.peso ?? null,
    sets: series.filter((s) => isWork(s.tipo)).length,
    prs,
    series,
  };

  const locais: SerieHist[] = series.map((s) => ({
    id: `local:${s.uid}`,
    appId: s.uid,
    exercicioId: s.exercicioId,
    treinoId: `local:${w.uid}`,
    data,
    n: s.n,
    carga: s.carga,
    reps: s.reps,
    rpe: s.rpe,
    tipo: s.tipo,
    pr: s.pr,
  }));

  stopRest();
  setState({
    active: null,
    pending: series.length ? [...state.pending, payload] : state.pending,
    series: [...state.series, ...locais],
    summary: payload,
    dias: series.length && !state.dias.includes(data) ? [...state.dias, data].sort() : state.dias,
  });
  if (series.length) void sync();
}

export const dismissSummary = () => setState({ summary: null });

// ---------------- fichas ----------------

export async function saveFicha(f: FichaDraft) {
  const anterior: Ficha | null = state.catalog?.fichas.find((x) => x.id === f.id) ?? null;
  await backend.saveFicha(f, anterior);
  await sync({ catalog: true });
}

export async function arquivarFicha(id: string) {
  await backend.arquivarFicha(id);
  const cat = state.catalog;
  if (cat) setState({ catalog: { ...cat, fichas: cat.fichas.filter((f) => f.id !== id) } });
}
