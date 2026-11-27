import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, BarChart } from 'recharts';
import { useStore } from '../store';
import { cap, e1rm, fmtDate, fmtKg, isWork, localDate } from '../lib';
import { GRUPOS } from '../types';
import type { SerieHist } from '../types';
import { IBack, ISearch, ITrophy } from './icons';

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function History() {
  const [view, setView] = useState<'resumo' | 'treinos' | 'exercicios'>('resumo');
  const [exId, setExId] = useState<string | null>(null);

  if (exId) return <ExerciseDetail id={exId} onBack={() => setExId(null)} />;

  return (
    <div className="page">
      <h1>Histórico</h1>
      <div className="seg">
        <button className={view === 'resumo' ? 'on' : ''} onClick={() => setView('resumo')}>Resumo</button>
        <button className={view === 'treinos' ? 'on' : ''} onClick={() => setView('treinos')}>Treinos</button>
        <button className={view === 'exercicios' ? 'on' : ''} onClick={() => setView('exercicios')}>Exercícios</button>
      </div>
      {view === 'resumo' && <Resumo onEx={setExId} />}
      {view === 'treinos' && <Sessions onEx={setExId} />}
      {view === 'exercicios' && <ExerciseList onEx={setExId} />}
    </div>
  );
}

function useNames() {
  const catalog = useStore((s) => s.catalog);
  return useMemo(() => new Map(catalog?.exercicios.map((e) => [e.id, e])), [catalog]);
}

function Sessions({ onEx }: { onEx: (id: string) => void }) {
  const series = useStore((s) => s.series);
  const names = useNames();
  const [limit, setLimit] = useState(20);

  const sessions = useMemo(() => {
    const m = new Map<string, SerieHist[]>();
    for (const s of series) {
      const k = s.treinoId ?? s.data;
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return [...m.entries()]
      .map(([id, ss]) => {
        const porEx = new Map<string, SerieHist[]>();
        for (const s of ss) porEx.set(s.exercicioId, [...(porEx.get(s.exercicioId) ?? []), s]);
        return {
          id,
          data: ss[0].data,
          local: id.startsWith('local:'),
          sets: ss.filter((s) => isWork(s.tipo)).length,
          prs: ss.filter((s) => s.pr).length,
          volume: ss.reduce((a, s) => a + (isWork(s.tipo) ? s.carga * s.reps : 0), 0),
          exs: [...porEx.entries()].map(([exId, xs]) => {
            const work = xs.filter((s) => isWork(s.tipo));
            const best = (work.length ? work : xs).reduce((a, b) => (e1rm(b.carga, b.reps) > e1rm(a.carga, a.reps) ? b : a));
            return { exId, n: work.length, best, pr: xs.some((s) => s.pr) };
          }),
        };
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [series]);

  if (!sessions.length) return <div className="empty">Nenhum treino registrado pelo app ainda.</div>;

  return (
    <div className="list">
      {sessions.slice(0, limit).map((s) => (
        <div key={s.id} className="card session-row">
          <div className="date-box">
            <div className="d">{s.data.slice(8)}</div>
            <div className="m">{fmtDate(s.data, { month: 'short' })}</div>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row" style={{ gap: 6, marginBottom: 4 }}>
              <span className="small muted">{cap(fmtDate(s.data, { weekday: 'long' }))}</span>
              <span className="spacer" />
              {s.prs > 0 && <span className="chip pr"><ITrophy /> {s.prs}</span>}
              {s.local && <span className="chip warn">não enviado</span>}
            </div>
            {s.exs.map((e) => (
              <button key={e.exId} className="ex-line" style={{ width: '100%', border: 0, background: 'none', padding: '3px 0', textAlign: 'left' }}
                onClick={() => onEx(e.exId)}>
                <span>{e.n}× {names.get(e.exId)?.nome ?? 'Exercício'}</span>
                <span className="best">{fmtKg(e.best.carga)} kg × {e.best.reps}{e.pr ? ' 🏆' : ''}</span>
              </button>
            ))}
            <div className="small muted" style={{ marginTop: 4 }}>
              {s.sets} séries · {Math.round(s.volume).toLocaleString('pt-BR')} kg de volume
            </div>
          </div>
        </div>
      ))}
      {sessions.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Carregar mais</button>}
    </div>
  );
}

function ExerciseList({ onEx }: { onEx: (id: string) => void }) {
  const series = useStore((s) => s.series);
  const names = useNames();
  const [q, setQ] = useState('');

  const rows = useMemo(() => {
    const m = new Map<string, { last: string; best: number; n: number }>();
    for (const s of series) {
      if (!isWork(s.tipo)) continue;
      const r = m.get(s.exercicioId) ?? { last: '', best: 0, n: 0 };
      r.last = s.data > r.last ? s.data : r.last;
      r.best = Math.max(r.best, e1rm(s.carga, s.reps));
      r.n++;
      m.set(s.exercicioId, r);
    }
    const nq = norm(q.trim());
    return [...m.entries()]
      .map(([id, r]) => ({ id, ...r, nome: names.get(id)?.nome ?? 'Exercício', grupo: names.get(id)?.grupo }))
      .filter((r) => !nq || norm(r.nome).includes(nq) || norm(r.grupo ?? '').includes(nq))
      .sort((a, b) => b.last.localeCompare(a.last));
  }, [series, names, q]);

  return (
    <>
      <div className="search row" style={{ gap: 0 }}>
        <span style={{ position: 'absolute', left: 12, color: 'var(--text-3)', width: 18, height: 18, display: 'flex' }}><ISearch /></span>
        <input className="input" style={{ paddingLeft: 38 }} placeholder="Buscar exercício" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="card" style={{ padding: '4px 14px' }}>
        {rows.map((r) => (
          <button key={r.id} className="pick" onClick={() => onEx(r.id)}>
            <div style={{ flex: 1 }}>
              <div>{r.nome}</div>
              <div className="sub">{r.grupo ? `${r.grupo} · ` : ''}{r.n} séries · último {fmtDate(r.last)}</div>
            </div>
            <div className="tnum" style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 700 }}>{fmtKg(Math.round(r.best * 10) / 10)}</div>
              <div className="sub">1RM est.</div>
            </div>
          </button>
        ))}
        {!rows.length && <div className="empty small">Nada por aqui ainda.</div>}
      </div>
    </>
  );
}

function ChartTip({ active, payload, unit }: any) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="tooltip">
      <div className="muted">{fmtDate(d.data, { day: '2-digit', month: 'short', year: '2-digit' })}</div>
      <div className="v">{fmtKg(Math.round(payload[0].value * 10) / 10)} {unit}</div>
      {d.top && <div className="muted">melhor série: {fmtKg(d.top.carga)} kg × {d.top.reps}</div>}
    </div>
  );
}

function ExerciseDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const series = useStore((s) => s.series);
  const ex = useNames().get(id);

  const { days, recordes, stats } = useMemo(() => {
    const work = series.filter((s) => s.exercicioId === id && isWork(s.tipo));
    const byDay = new Map<string, SerieHist[]>();
    for (const s of work) byDay.set(s.data, [...(byDay.get(s.data) ?? []), s]);
    const days = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([data, ss]) => {
        const top = ss.reduce((a, b) => (e1rm(b.carga, b.reps) > e1rm(a.carga, a.reps) ? b : a));
        return {
          data,
          label: fmtDate(data),
          e1rm: Math.round(e1rm(top.carga, top.reps) * 10) / 10,
          volume: ss.reduce((a, s) => a + s.carga * s.reps, 0),
          top,
          sets: ss.sort((a, b) => a.n - b.n),
        };
      });
    // melhor carga para cada nº de repetições (1–15)
    const rec = new Map<number, SerieHist>();
    for (const s of work) {
      const r = rec.get(s.reps);
      if (s.reps <= 15 && (!r || s.carga > r.carga)) rec.set(s.reps, s);
    }
    const recordes = [...rec.values()].sort((a, b) => a.reps - b.reps);
    const best = days.reduce((m, d) => Math.max(m, d.e1rm), 0);
    const maxCarga = work.reduce((m, s) => Math.max(m, s.carga), 0);
    return { days, recordes, stats: { best, maxCarga, sessoes: days.length, prs: work.filter((s) => s.pr).length } };
  }, [series, id]);

  const vals = days.map((d) => d.e1rm);
  const yDomain: [number, number] = [
    Math.floor((Math.min(...vals) - 2) / 5) * 5,
    Math.ceil((Math.max(...vals) + 2) / 5) * 5,
  ];
  const axis = { stroke: 'var(--text-3)', fontSize: 11, tickLine: false, axisLine: false } as const;

  return (
    <div className="page">
      <div className="row" style={{ gap: 4, marginLeft: -10 }}>
        <button className="icon-btn" aria-label="Voltar" onClick={onBack}><IBack /></button>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 22 }}>{ex?.nome ?? 'Exercício'}</h1>
          <div className="small muted">{[ex?.grupo, ex?.equipamento].filter(Boolean).join(' · ')}</div>
        </div>
      </div>

      <div className="stats">
        <div className="stat"><div className="v">{fmtKg(stats.best)}</div><div className="l">melhor 1RM est. (kg)</div></div>
        <div className="stat"><div className="v">{fmtKg(stats.maxCarga)}</div><div className="l">carga máxima (kg)</div></div>
        <div className="stat"><div className="v">{stats.prs}</div><div className="l">PRs em {stats.sessoes} treinos</div></div>
      </div>

      {days.length >= 2 ? (
        <>
          <div className="card chart-card">
            <h3>1RM estimado</h3>
            <div className="small muted">melhor série de cada treino (fórmula de Epley)</div>
            <div className="chart-box">
              <ResponsiveContainer>
                <LineChart data={days} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="var(--grid)" vertical={false} />
                  <XAxis dataKey="label" {...axis} minTickGap={24} />
                  <YAxis {...axis} width={40} domain={yDomain} ticks={yTicks(yDomain)} allowDecimals={false} />
                  <Tooltip content={<ChartTip unit="kg" />} cursor={{ stroke: 'var(--text-3)', strokeDasharray: '3 3' }} />
                  <Line type="monotone" dataKey="e1rm" stroke="var(--series-1)" strokeWidth={2}
                    dot={{ r: 4, fill: 'var(--series-1)', stroke: 'var(--surface)', strokeWidth: 2 }}
                    activeDot={{ r: 6, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card chart-card">
            <h3>Volume por treino</h3>
            <div className="small muted">carga × repetições, sem aquecimento</div>
            <div className="chart-box">
              <ResponsiveContainer>
                <BarChart data={days} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap={2}>
                  <CartesianGrid stroke="var(--grid)" vertical={false} />
                  <XAxis dataKey="label" {...axis} minTickGap={24} />
                  <YAxis {...axis} width={40} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))} />
                  <Tooltip content={<ChartTip unit="kg" />} cursor={{ fill: 'var(--surface-2)' }} />
                  <Bar dataKey="volume" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      ) : (
        <div className="card muted small">Os gráficos aparecem a partir do segundo treino com este exercício.</div>
      )}

      {recordes.length > 0 && (
        <div className="card">
          <h3>Recordes por repetições</h3>
          <table className="hist">
            <thead><tr><th>Reps</th><th>Carga</th><th>Data</th></tr></thead>
            <tbody>
              {recordes.map((r) => (
                <tr key={r.reps}><td>{r.reps}</td><td><b>{fmtKg(r.carga)} kg</b></td><td className="muted">{fmtDate(r.data, { day: '2-digit', month: 'short', year: '2-digit' })}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <h3>Treinos</h3>
        <table className="hist">
          <thead><tr><th>Data</th><th>Séries</th><th style={{ textAlign: 'right' }}>1RM</th></tr></thead>
          <tbody>
            {[...days].reverse().map((d) => (
              <tr key={d.data}>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(d.data)}</td>
                <td>{d.sets.map((s) => `${fmtKg(s.carga)}×${s.reps}${s.pr ? '🏆' : ''}`).join('  ·  ')}</td>
                <td style={{ textAlign: 'right' }}>{fmtKg(d.e1rm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function yTicks([lo, hi]: [number, number]) {
  const step = [5, 10, 20, 25, 50, 100].find((s) => (hi - lo) / s <= 5) ?? 100;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

function Resumo({ onEx }: { onEx: (id: string) => void }) {
  const series = useStore((s) => s.series);
  const dias = useStore((s) => s.dias);
  const names = useNames();
  const [janela, setJanela] = useState(7);

  const { porGrupo, maxGrupo, totalSeries } = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - (janela - 1));
    const desde = localDate(d);
    const m = new Map<string, number>(GRUPOS.map((g) => [g, 0]));
    let total = 0;
    for (const s of series) {
      if (s.data < desde || !isWork(s.tipo)) continue;
      const g = names.get(s.exercicioId)?.grupo ?? 'Outro';
      m.set(g, (m.get(g) ?? 0) + 1);
      total++;
    }
    const porGrupo = [...m.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    return { porGrupo, maxGrupo: Math.max(1, ...porGrupo.map(([, n]) => n)), totalSeries: total };
  }, [series, names, janela]);

  // 16 semanas, colunas = semanas (seg→dom), dias treinados vêm do Registro + séries do app
  const heat = useMemo(() => {
    const feitos = new Set([...dias, ...series.map((s) => s.data)]);
    const hoje = new Date();
    const hojeStr = localDate(hoje);
    const seg = new Date(hoje);
    seg.setDate(hoje.getDate() - ((hoje.getDay() + 6) % 7) - 15 * 7);
    const cells: { d: string; on: boolean; today: boolean; future: boolean }[] = [];
    for (let i = 0; i < 16 * 7; i++) {
      const x = new Date(seg);
      x.setDate(seg.getDate() + i);
      const d = localDate(x);
      cells.push({ d, on: feitos.has(d), today: d === hojeStr, future: d > hojeStr });
    }
    const semanas = Array.from({ length: 16 }, (_, w) => cells.slice(w * 7, w * 7 + 7).filter((c) => c.on).length);
    const passadas = semanas.slice(0, -1);
    const media = passadas.reduce((a, b) => a + b, 0) / passadas.length;
    let seq = 0;
    for (let w = semanas.length - 2; w >= 0 && semanas[w] >= 4; w--) seq++;
    return { cells, media, seq, estaSemana: semanas[semanas.length - 1] };
  }, [dias, series]);

  const prsRecentes = useMemo(
    () => series.filter((s) => s.pr).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 8),
    [series],
  );

  return (
    <div className="list">
      <div className="card list">
        <div className="row"><h3 style={{ flex: 1 }}>Frequência</h3><span className="small muted">16 semanas</span></div>
        <div className="heat" aria-label="Dias treinados nas últimas 16 semanas">
          {heat.cells.map((c) => (
            <span key={c.d} className={[c.on && 'on', c.today && 'today', c.future && 'future'].filter(Boolean).join(' ')}
              title={`${fmtDate(c.d, { weekday: 'short', day: '2-digit', month: 'short' })}${c.on ? ' · treinou' : ''}`} />
          ))}
        </div>
        <div className="legend">
          <span><i style={{ background: 'var(--series-1)' }} />treinou</span>
          <span><i style={{ background: 'var(--surface-2)' }} />descanso</span>
        </div>
        <div className="stats">
          <div className="stat"><div className="v">{heat.estaSemana}</div><div className="l">treinos nesta semana</div></div>
          <div className="stat"><div className="v">{heat.media.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</div><div className="l">média por semana</div></div>
          <div className="stat"><div className="v">{heat.seq}</div><div className="l">semanas seguidas com 4+</div></div>
        </div>
      </div>

      <div className="card list">
        <div className="row">
          <h3 style={{ flex: 1 }}>Séries por grupo muscular</h3>
          <div className="seg">
            {[7, 30].map((n) => <button key={n} className={janela === n ? 'on' : ''} onClick={() => setJanela(n)}>{n} dias</button>)}
          </div>
        </div>
        {porGrupo.length ? (
          <>
            <div className="bars">
              {porGrupo.map(([g, n]) => (
                <div key={g} className="bar-row" title={`${g}: ${n} séries`}>
                  <span>{g}</span>
                  <div className="track"><div className="fill" style={{ width: `${(n / maxGrupo) * 100}%` }} /></div>
                  <span className="n">{n}</span>
                </div>
              ))}
            </div>
            <div className="small muted">
              {totalSeries} séries válidas (sem aquecimento). Referência comum para hipertrofia: 10–20 séries por grupo por semana.
            </div>
          </>
        ) : (
          <div className="small muted">Nenhuma série registrada pelo app nesse período.</div>
        )}
      </div>

      <div className="card">
        <h3>PRs recentes</h3>
        {prsRecentes.length ? (
          <table className="hist">
            <tbody>
              {prsRecentes.map((s) => (
                <tr key={s.id} onClick={() => onEx(s.exercicioId)} style={{ cursor: 'pointer' }}>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(s.data)}</td>
                  <td>{names.get(s.exercicioId)?.nome ?? 'Exercício'}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><b>{fmtKg(s.carga)} kg × {s.reps}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="small muted" style={{ marginTop: 6 }}>Seus recordes vão aparecer aqui.</div>
        )}
      </div>
    </div>
  );
}
