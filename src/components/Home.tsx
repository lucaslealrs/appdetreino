import { useMemo, useState } from 'react';
import { dismissSummary, startWorkout, sync, useStore } from '../store';
import { cap, fmtDate, fmtDuration, localDate } from '../lib';
import { DIVISOES, type Ficha, type TreinoPayload } from '../types';
import { FichaEditor } from './FichaEditor';
import { IEdit, IPlay, IPlus, ISync, ITrophy } from './icons';
import { Sheet } from './Sheet';
import { ask } from './Confirm';

export function Home({ go }: { go: (tab: string) => void }) {
  const catalog = useStore((s) => s.catalog);
  const series = useStore((s) => s.series);
  const active = useStore((s) => s.active);
  const pending = useStore((s) => s.pending);
  const syncing = useStore((s) => s.syncing);
  const error = useStore((s) => s.error);
  const summary = useStore((s) => s.summary);
  const dias = useStore((s) => s.dias);
  const [livre, setLivre] = useState(false);
  const [editando, setEditando] = useState<Ficha | 'nova' | null>(null);

  const stats = useMemo(() => {
    const hoje = new Date();
    const seg = new Date(hoje);
    seg.setDate(hoje.getDate() - ((hoje.getDay() + 6) % 7));
    const inicioSemana = localDate(seg);
    const inicioMes = localDate(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
    const semana = series.filter((s) => s.data >= inicioSemana);
    return {
      treinos: new Set([...semana.map((s) => s.data), ...dias.filter((d) => d >= inicioSemana)]).size,
      series: semana.filter((s) => s.tipo !== 'Aquecimento').length,
      prs: series.filter((s) => s.data >= inicioMes && s.pr).length,
    };
  }, [series, dias]);

  const ultimoPorFicha = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of catalog?.fichas ?? []) {
      const ids = new Set(f.itens.map((i) => i.exercicioId));
      let last = '';
      for (const s of series) if (ids.has(s.exercicioId) && s.data > last) last = s.data;
      if (last) m.set(f.id, last);
    }
    return m;
  }, [catalog, series]);

  const exNome = useMemo(() => new Map(catalog?.exercicios.map((e) => [e.id, e.nome])), [catalog]);

  async function iniciar(fichaId: string | null, divisao?: string) {
    if (active && !(await ask('Já existe um treino em andamento. Descartar e começar outro?', { ok: 'Descartar e começar', danger: true }))) return;
    startWorkout(fichaId, divisao);
    go('treino');
  }

  if (editando) {
    return <FichaEditor ficha={editando === 'nova' ? null : editando} onClose={() => setEditando(null)} />;
  }

  const hojeTxt = cap(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="muted small">{hojeTxt}</div>
          <h1>Bora treinar</h1>
        </div>
        <button className="icon-btn" aria-label="Sincronizar" onClick={() => sync({ catalog: true })}>
          <ISync spin={syncing} />
        </button>
      </div>

      {pending.length > 0 && (
        <div className="banner warn">
          {pending.length} treino(s) aguardando envio ao Notion.{error ? ` ${error}` : ''}
        </div>
      )}
      {!pending.length && error && <div className="banner warn">{error}</div>}

      {summary && <SummaryCard summary={summary} />}

      {active && (
        <button className="card resume" onClick={() => go('treino')} style={{ textAlign: 'left' }}>
          <div className="row">
            <div style={{ flex: 1 }}>
              <div className="small muted">Treino em andamento · {fmtDuration(Date.now() - active.inicio)}</div>
              <h2>{active.nome}</h2>
            </div>
            <span className="btn" style={{ background: 'rgb(255 255 255 / 0.2)', color: 'inherit' }}>Continuar</span>
          </div>
        </button>
      )}

      <MetaCard dias={dias} />

      <div className="stats">
        <div className="stat"><div className="v">{stats.treinos}</div><div className="l">treinos na semana</div></div>
        <div className="stat"><div className="v">{stats.series}</div><div className="l">séries na semana</div></div>
        <div className="stat"><div className="v">{stats.prs}</div><div className="l">PRs no mês</div></div>
      </div>

      <div className="row" style={{ marginTop: 4 }}>
        <h2 style={{ flex: 1 }}>Fichas</h2>
        <button className="btn ghost" onClick={() => setEditando('nova')}><IPlus /> Nova</button>
      </div>

      {!catalog && syncing && <div className="empty">Carregando do Notion…</div>}
      {catalog && catalog.fichas.length === 0 && (
        <div className="card muted small">
          Nenhuma ficha ainda. Toque em <b>+ Nova</b> para montar seu Push, Pull, Legs… ou comece um treino livre.
        </div>
      )}

      <div className="list">
        {catalog?.fichas.map((f) => (
          <div key={f.id} className="card ficha-card">
            <div className="info">
              <div className="row" style={{ gap: 8 }}>
                <h3>{f.nome}</h3>
                {f.divisao !== f.nome && <span className="chip">{f.divisao}</span>}
              </div>
              <div className="ex-names">
                {f.itens.length} exercícios · {f.itens.map((i) => exNome.get(i.exercicioId)).filter(Boolean).join(', ')}
              </div>
              <div className="small muted" style={{ marginTop: 2 }}>
                {ultimoPorFicha.get(f.id) ? `Último: ${fmtDate(ultimoPorFicha.get(f.id)!, { weekday: 'short', day: '2-digit', month: 'short' })}` : 'Ainda não realizada'}
              </div>
            </div>
            <button className="icon-btn" aria-label={`Editar ${f.nome}`} onClick={() => setEditando(f)}><IEdit /></button>
            <button className="btn primary" aria-label={`Iniciar ${f.nome}`} onClick={() => iniciar(f.id)}>
              <IPlay />
            </button>
          </div>
        ))}
        <button className="btn block" onClick={() => setLivre(true)}>
          <IPlus /> Treino livre
        </button>
      </div>

      {livre && (
        <Sheet title="Treino livre" onClose={() => setLivre(false)}>
          <div className="muted small">Qual divisão registrar no Notion?</div>
          <div className="seg">
            {DIVISOES.map((d) => (
              <button key={d} onClick={() => { setLivre(false); iniciar(null, d); }}>{d}</button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}

function SummaryCard({ summary: s }: { summary: TreinoPayload }) {
  const volume = s.series.reduce((acc, x) => acc + (x.tipo === 'Aquecimento' ? 0 : x.carga * x.reps), 0);
  const pending = useStore((st) => st.pending.some((p) => p.uid === s.uid));
  return (
    <div className="card summary">
      <div className="big">{s.prs ? '🏆' : '💪'}</div>
      <h2>{s.nome} concluído!</h2>
      <div className="stats" style={{ width: '100%' }}>
        <div className="stat"><div className="v">{s.sets}</div><div className="l">séries</div></div>
        <div className="stat"><div className="v">{s.duracaoMin}′</div><div className="l">duração</div></div>
        <div className="stat"><div className="v">{s.prs}</div><div className="l">PRs</div></div>
      </div>
      <div className="small muted">
        Volume: {Math.round(volume).toLocaleString('pt-BR')} kg ·{' '}
        {pending ? 'enviando ao Notion…' : 'salvo no Notion ✓'}
      </div>
      {s.prs > 0 && (
        <div className="list" style={{ width: '100%', gap: 4 }}>
          {s.series.filter((x) => x.pr).map((x) => (
            <div key={x.uid} className="ex-line">
              <span><span className="chip pr"><ITrophy /> PR</span> {x.exercicioNome}</span>
              <span className="best">{x.carga} kg × {x.reps}</span>
            </div>
          ))}
        </div>
      )}
      <button className="btn" onClick={dismissSummary}>Fechar</button>
    </div>
  );
}

const META = 260;

function MetaCard({ dias }: { dias: string[] }) {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const feitos = dias.filter((d) => d.startsWith(String(ano))).length;
  const inicio = new Date(ano, 0, 1).getTime();
  const totalDias = (new Date(ano + 1, 0, 1).getTime() - inicio) / 86400000;
  const passados = Math.floor((hoje.getTime() - inicio) / 86400000) + 1;
  const esperado = Math.round((META * passados) / totalDias);
  const diff = feitos - esperado;
  const restantes = Math.max(0, totalDias - passados);
  const faltam = Math.max(0, META - feitos);
  const porSemana = restantes > 0 ? (faltam / (restantes / 7)) : 0;
  const pct = Math.min(100, (feitos / META) * 100);
  return (
    <div className="card meta">
      <div className="row" style={{ alignItems: 'baseline' }}>
        <div style={{ flex: 1 }}>
          <div className="small muted">Meta {ano}: {META} dias de academia</div>
          <div className="meta-n tnum">{feitos}<span className="muted"> / {META}</span></div>
        </div>
        <span className={`chip ${diff >= 0 ? 'ok' : 'warn'}`}>
          {diff >= 0 ? `${diff} à frente do ritmo` : `${-diff} atrás do ritmo`}
        </span>
      </div>
      <div className="meta-bar" role="progressbar" aria-valuenow={feitos} aria-valuemax={META} aria-label="Progresso da meta">
        <div style={{ width: `${pct}%` }} />
        <i style={{ left: `${Math.min(100, (esperado / META) * 100)}%` }} title="Onde você deveria estar hoje" />
      </div>
      <div className="small muted">
        {faltam === 0
          ? 'Meta batida! 🎉'
          : faltam > restantes
            ? `Faltam ${faltam} dias e restam ${restantes} no ano: a meta não fecha mais, mas dá para chegar a ${feitos + restantes}.`
            : restantes > 0
            ? `Faltam ${faltam} dias em ${restantes} restantes — média de ${porSemana.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} treinos por semana.`
            : `Faltaram ${faltam} dias.`}
      </div>
    </div>
  );
}
