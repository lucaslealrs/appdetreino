import { useMemo, useState } from 'react';
import { arquivarFicha, saveFicha, useStore } from '../store';
import { DIVISOES, type Ficha, type FichaItem } from '../types';
import { ExercisePicker } from './ExercisePicker';
import { ask } from './Confirm';
import { IBack, IPlus, IX } from './icons';

const DESCANSOS = [45, 60, 90, 120, 150, 180, 240];
const fmtDesc = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

export function FichaEditor({ ficha, onClose }: { ficha: Ficha | null; onClose: () => void }) {
  const catalog = useStore((s) => s.catalog);
  const exById = useMemo(() => new Map(catalog?.exercicios.map((e) => [e.id, e])), [catalog]);
  const [nome, setNome] = useState(ficha?.nome ?? '');
  const [divisao, setDivisao] = useState(ficha?.divisao ?? 'Push');
  const [itens, setItens] = useState<FichaItem[]>(() => (ficha?.itens ?? []).map((i) => ({ ...i })));
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const setItem = (i: number, patch: Partial<FichaItem>) =>
    setItens((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) =>
    setItens((xs) => {
      const a = [...xs];
      [a[i], a[i + d]] = [a[i + d], a[i]];
      return a;
    });

  async function salvar() {
    setBusy(true);
    setErr(null);
    try {
      await saveFicha({
        id: ficha?.id,
        nome: nome.trim(),
        divisao,
        ordem: ficha?.ordem ?? (catalog?.fichas.length ?? 0) + 1,
        itens: itens.map((it, i) => ({ ...it, ordem: i + 1, reps: it.reps?.trim() || null })),
      });
      onClose();
    } catch (e: any) {
      setErr(e?.message ?? 'Não consegui salvar a ficha.');
    } finally {
      setBusy(false);
    }
  }

  async function arquivar() {
    if (!ficha) return;
    if (!(await ask(`Arquivar a ficha “${ficha.nome}”? Ela some do app, mas continua no Notion (desmarque “Arquivada” para trazer de volta).`, { ok: 'Arquivar', danger: true }))) return;
    setBusy(true);
    try {
      await arquivarFicha(ficha.id);
      onClose();
    } catch (e: any) {
      setErr(e?.message ?? 'Não consegui arquivar.');
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="row" style={{ gap: 4, marginLeft: -10 }}>
        <button className="icon-btn" aria-label="Voltar" onClick={onClose}><IBack /></button>
        <h1 style={{ fontSize: 22, flex: 1 }}>{ficha ? 'Editar ficha' : 'Nova ficha'}</h1>
      </div>

      <label className="field" htmlFor="ficha-nome">Nome
        <input id="ficha-nome" className="input" value={nome} placeholder="Ex.: Push A" onChange={(e) => setNome(e.target.value)} />
      </label>
      <div className="field">Divisão (vai para “Divisão de Treino” no Registro)
        <div className="seg">
          {DIVISOES.map((d) => (
            <button key={d} className={divisao === d ? 'on' : ''} onClick={() => setDivisao(d)}>{d}</button>
          ))}
        </div>
      </div>

      <div className="row"><h2 style={{ flex: 1 }}>Exercícios</h2><span className="muted small">{itens.length}</span></div>
      <div className="list">
        {itens.map((it, i) => {
          const ex = exById.get(it.exercicioId);
          return (
            <div key={`${it.exercicioId}-${i}`} className="card ficha-item">
              <div className="row" style={{ gap: 6 }}>
                <span className="ordem">{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3>{ex?.nome ?? 'Exercício removido do catálogo'}</h3>
                  {ex?.grupo && <div className="ex-meta">{ex.grupo}</div>}
                </div>
                <button className="icon-btn" aria-label="Subir" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button className="icon-btn" aria-label="Descer" disabled={i === itens.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button className="icon-btn" aria-label="Remover" onClick={() => setItens((xs) => xs.filter((_, j) => j !== i))}><IX /></button>
              </div>
              <div className="item-grid">
                <label className="field">Séries
                  <div className="stepper">
                    <button onClick={() => setItem(i, { series: Math.max(1, it.series - 1) })} aria-label="Menos séries">−</button>
                    <span className="tnum">{it.series}</span>
                    <button onClick={() => setItem(i, { series: Math.min(10, it.series + 1) })} aria-label="Mais séries">+</button>
                  </div>
                </label>
                <label className="field">Reps
                  <input className="input" value={it.reps ?? ''} placeholder="8-10" inputMode="text"
                    onChange={(e) => setItem(i, { reps: e.target.value })} />
                </label>
                <label className="field">Descanso
                  <select className="select" value={it.descanso} onChange={(e) => setItem(i, { descanso: Number(e.target.value) })}>
                    {DESCANSOS.map((d) => <option key={d} value={d}>{fmtDesc(d)}</option>)}
                  </select>
                </label>
              </div>
            </div>
          );
        })}
        {!itens.length && <div className="card muted small">Adicione os exercícios na ordem em que você faz.</div>}
        <button className="btn block" onClick={() => setPicker(true)}><IPlus /> Adicionar exercício</button>
      </div>

      {err && <div className="banner warn">{err}</div>}
      <button className="btn primary lg" disabled={busy || !nome.trim() || !itens.length} onClick={salvar}>
        {busy ? 'Salvando no Notion…' : 'Salvar ficha'}
      </button>
      {ficha && <button className="btn ghost danger" disabled={busy} onClick={arquivar}>Arquivar ficha</button>}

      {picker && (
        <ExercisePicker
          onClose={() => setPicker(false)}
          onPick={(e) => {
            setPicker(false);
            const ultimo = itens[itens.length - 1];
            setItens((xs) => [...xs, {
              exercicioId: e.id, ordem: xs.length + 1, series: ultimo?.series ?? 3,
              reps: ultimo?.reps ?? '8-12', descanso: ultimo?.descanso ?? 90, obs: null,
            }]);
          }}
        />
      )}
    </div>
  );
}
