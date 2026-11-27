import { useEffect, useMemo, useState } from 'react';
import { cancelWorkout, finishWorkout, newSet, setAcademia, updateActive, useStore } from '../store';
import { fmtDuration, fmtKg, isWork, lastSession, localDate, parseNum } from '../lib';
import { startRest } from '../timer';
import { ACADEMIAS, TIPOS, type ExDraft, type SerieHist, type SetDraft } from '../types';
import { ExercisePicker } from './ExercisePicker';
import { ICheck, IMore, IPlus } from './icons';
import { Sheet } from './Sheet';
import { ask } from './Confirm';

export function Workout({ go }: { go: (tab: string) => void }) {
  const active = useStore((s) => s.active);
  const series = useStore((s) => s.series);
  const [picker, setPicker] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [fim, setFim] = useState(false);
  const catalog = useStore((s) => s.catalog);
  const equip = useMemo(() => new Map(catalog?.exercicios.map((e) => [e.id, e.equipamento])), [catalog]);
  const [, tick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const hoje = active ? localDate(new Date(active.inicio)) : '';
  const prevByEx = useMemo(() => {
    const m = new Map<string, SerieHist[]>();
    for (const ex of active?.exercicios ?? []) m.set(ex.exercicioId, lastSession(series, ex.exercicioId, hoje));
    return m;
  }, [active?.exercicios.map((e) => e.exercicioId).join(), series, hoje]);

  if (!active) {
    return (
      <div className="page">
        <h1>Treino</h1>
        <div className="empty">
          Nenhum treino em andamento.
          <div style={{ marginTop: 12 }}>
            <button className="btn primary" onClick={() => go('inicio')}>Escolher ficha</button>
          </div>
        </div>
      </div>
    );
  }

  const feitas = active.exercicios.reduce((n, e) => n + e.sets.filter((s) => s.feito).length, 0);
  const total = active.exercicios.reduce((n, e) => n + e.sets.length, 0);

  const setEx = (uid: string, fn: (e: ExDraft) => ExDraft) =>
    updateActive((w) => ({ ...w, exercicios: w.exercicios.map((e) => (e.uid === uid ? fn(e) : e)) }));

  async function finalizar() {
    if (!feitas) {
      if (await ask('Nenhuma série marcada como feita. Descartar o treino?', { ok: 'Descartar', danger: true })) {
        cancelWorkout();
        go('inicio');
      }
      return;
    }
    setFim(true);
  }

  const menuEx = active.exercicios.find((e) => e.uid === menu);
  const menuIdx = menuEx ? active.exercicios.indexOf(menuEx) : -1;

  return (
    <div className="page" style={{ paddingTop: 0 }}>
      <div className="wk-head">
        <div className="row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{active.nome}</h2>
            <div className="clock">⏱ {fmtDuration(Date.now() - active.inicio)} · {feitas}/{total} séries</div>
          </div>
          <button className="btn primary" onClick={finalizar}>Finalizar</button>
        </div>
        <div className="seg" style={{ marginTop: 8 }} role="group" aria-label="Academia">
          {ACADEMIAS.map((a) => (
            <button key={a} className={active.academia === a ? 'on' : ''}
              onClick={() => setAcademia(active.academia === a ? null : a)}>
              {a.replace('Selfit ', '')}
            </button>
          ))}
        </div>
      </div>

      {active.exercicios.map((ex) => (
        <ExerciseCard
          key={ex.uid}
          ex={ex}
          prev={prevByEx.get(ex.exercicioId) ?? []}
          equipamento={equip.get(ex.exercicioId) ?? null}
          onChange={(fn) => setEx(ex.uid, fn)}
          onMenu={() => setMenu(ex.uid)}
        />
      ))}

      <button className="btn block" onClick={() => setPicker(true)}><IPlus /> Adicionar exercício</button>


      <button className="btn ghost danger" onClick={async () => {
        if (await ask('Descartar este treino? Nada será salvo.', { ok: 'Descartar', danger: true })) {
          cancelWorkout();
          go('inicio');
        }
      }}>
        Descartar treino
      </button>

      {fim && <FinishSheet onClose={() => setFim(false)} onDone={() => go('inicio')} feitas={feitas} total={total} />}

      {picker && (
        <ExercisePicker
          onClose={() => setPicker(false)}
          onPick={(e) => {
            setPicker(false);
            updateActive((w) => ({
              ...w,
              exercicios: [...w.exercicios, {
                uid: crypto.randomUUID?.() ?? String(Date.now()),
                exercicioId: e.id, nome: e.nome, descanso: 90, alvo: null, obs: null,
                sets: [newSet(), newSet(), newSet()],
              }],
            }));
          }}
        />
      )}

      {menuEx && (
        <Sheet title={menuEx.nome} onClose={() => setMenu(null)}>
          <label className="field">Descanso entre séries
            <div className="seg">
              {[45, 60, 90, 120, 150, 180, 240].map((s) => (
                <button key={s} className={menuEx.descanso === s ? 'on' : ''}
                  onClick={() => setEx(menuEx.uid, (e) => ({ ...e, descanso: s }))}>
                  {s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}
                </button>
              ))}
            </div>
          </label>
          <div className="row">
            <button className="btn" style={{ flex: 1 }} disabled={menuIdx <= 0} onClick={() => move(menuIdx, -1)}>↑ Subir</button>
            <button className="btn" style={{ flex: 1 }} disabled={menuIdx >= active.exercicios.length - 1} onClick={() => move(menuIdx, 1)}>↓ Descer</button>
          </div>
          <button className="btn" disabled={menuEx.sets.length <= 1}
            onClick={() => setEx(menuEx.uid, (e) => ({ ...e, sets: e.sets.slice(0, -1) }))}>
            Remover última série
          </button>
          <button className="btn danger" onClick={() => {
            updateActive((w) => ({ ...w, exercicios: w.exercicios.filter((e) => e.uid !== menuEx.uid) }));
            setMenu(null);
          }}>Remover exercício</button>
        </Sheet>
      )}
    </div>
  );

  function move(i: number, d: number) {
    updateActive((w) => {
      const arr = [...w.exercicios];
      [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
      return { ...w, exercicios: arr };
    });
  }
}

const TIPO_LABEL: Record<string, string> = { Aquecimento: 'A', 'Drop set': 'D', Falha: 'F' };

function FinishSheet({ onClose, onDone, feitas, total }: { onClose: () => void; onDone: () => void; feitas: number; total: number }) {
  const active = useStore((s) => s.active)!;
  const [peso, setPeso] = useState('');
  const naoFeitas = total - feitas;
  return (
    <Sheet title="Finalizar treino" onClose={onClose}>
      <div className="stats">
        <div className="stat"><div className="v">{feitas}</div><div className="l">séries feitas</div></div>
        <div className="stat"><div className="v">{Math.max(1, Math.round((Date.now() - active.inicio) / 60000))}′</div><div className="l">duração</div></div>
        <div className="stat"><div className="v" style={{ fontSize: 15, paddingTop: 6 }}>{active.academia?.replace('Selfit ', '') ?? '—'}</div><div className="l">academia</div></div>
      </div>
      {naoFeitas > 0 && <div className="banner warn">{naoFeitas} série(s) não marcada(s) serão descartadas.</div>}
      <label className="field" htmlFor="fim-peso">Peso corporal hoje (opcional)
        <input id="fim-peso" className="input" inputMode="decimal" placeholder="kg" value={peso} onChange={(e) => setPeso(e.target.value)} />
      </label>
      <label className="field" htmlFor="fim-obs">Observações (vai para “Obs” no Notion)
        <textarea id="fim-obs" className="input" rows={2} value={active.obs} placeholder="Opcional"
          onChange={(e) => updateActive((w) => ({ ...w, obs: e.target.value }))} />
      </label>
      <button className="btn primary lg" onClick={() => {
        const p = parseNum(peso);
        finishWorkout({ peso: p > 0 ? p : null });
        onDone();
      }}>Salvar no Notion</button>
    </Sheet>
  );
}

function ExerciseCard({ ex, prev, equipamento, onChange, onMenu }: {
  ex: ExDraft;
  prev: SerieHist[];
  equipamento: string | null;
  onChange: (fn: (e: ExDraft) => ExDraft) => void;
  onMenu: () => void;
}) {
  const setSet = (uid: string, patch: Partial<SetDraft>) =>
    onChange((e) => ({ ...e, sets: e.sets.map((s) => (s.uid === uid ? { ...s, ...patch } : s)) }));

  const alvoReps = ex.alvo?.split('×')[1]?.split('-')[0];
  const descansoTxt = ex.descanso < 60 ? `${ex.descanso}s` : `${Math.floor(ex.descanso / 60)}:${String(ex.descanso % 60).padStart(2, '0')}`;

  // progressão dupla: bateu o topo da faixa em todas as séries da última vez -> sobe a carga
  const topo = Number(ex.alvo?.split('×')[1]?.split('-').pop());
  const prevWork = prev.filter((p) => isWork(p.tipo));
  const passo = equipamento === 'Halter' ? 2 : 2.5;
  const cargaMax = prevWork.reduce((m, p) => Math.max(m, p.carga), 0);
  const subir = topo > 0 && prevWork.length > 0 && cargaMax > 0 && prevWork.every((p) => p.reps >= topo);
  const sugerida = subir ? String(cargaMax + passo) : null;

  // placeholders: o que você digitou na série anterior > sugestão de progressão > última sessão > alvo da ficha
  const hints = ex.sets.map((s, i) => {
    const p = prev[i] ?? prev[prev.length - 1];
    const acima = ex.sets.slice(0, i).reverse().find((x) => x.carga || x.reps);
    const base = s.tipo === 'Aquecimento' ? null : sugerida;
    return {
      carga: acima?.carga || base || (p ? String(p.carga) : ''),
      reps: acima?.reps || (base ? (alvoReps ?? '') : p ? String(p.reps) : alvoReps ?? ''),
    };
  });

  function toggle(s: SetDraft, i: number) {
    if (s.feito) return setSet(s.uid, { feito: false });
    const carga = s.carga || hints[i].carga;
    const reps = s.reps || hints[i].reps;
    if (!reps) return;
    setSet(s.uid, { feito: true, carga, reps });
    startRest(s.tipo === 'Aquecimento' ? Math.min(60, ex.descanso) : ex.descanso);
  }

  return (
    <div className="card ex-card">
      <div className="ex-title">
        <div style={{ flex: 1 }}>
          <h3>{ex.nome}</h3>
          <div className="ex-meta">
            {[ex.alvo && `Meta ${ex.alvo}`, `descanso ${descansoTxt}`, ex.obs].filter(Boolean).join(' · ')}
          </div>
          {sugerida && (
            <span className="chip up" style={{ marginTop: 6 }}>
              ↑ Você bateu {topo} reps em tudo — tente {fmtKg(Number(sugerida))} kg
            </span>
          )}
        </div>
        <button className="icon-btn" aria-label="Opções do exercício" onClick={onMenu}><IMore /></button>
      </div>
      <table className="sets">
        <colgroup>
          <col style={{ width: 40 }} /><col style={{ width: 64 }} /><col /><col /><col style={{ width: 52 }} /><col style={{ width: 44 }} />
        </colgroup>
        <thead>
          <tr><th>Série</th><th>Anterior</th><th>kg</th><th>Reps</th><th>RPE</th><th></th></tr>
        </thead>
        <tbody>
          {ex.sets.map((s, i) => {
            const p = prev[i];
            let workN = 0;
            for (let j = 0; j <= i; j++) if (ex.sets[j].tipo !== 'Aquecimento') workN++;
            return (
              <tr key={s.uid} className={s.feito ? 'done' : ''}>
                <td>
                  <button
                    className={`set-n t-${s.tipo.split(' ')[0]}`}
                    title="Toque para mudar o tipo (Normal, Aquecimento, Drop set, Falha)"
                    onClick={() => setSet(s.uid, { tipo: TIPOS[(TIPOS.indexOf(s.tipo) + 1) % TIPOS.length] })}
                  >
                    {TIPO_LABEL[s.tipo] ?? workN}
                  </button>
                </td>
                <td className="prev">{p ? `${fmtKg(p.carga)}×${p.reps}` : '—'}</td>
                <td>
                  <input className="num-in" inputMode="decimal" placeholder={hints[i].carga} value={s.carga}
                    aria-label={`Carga série ${i + 1}`}
                    onChange={(e) => setSet(s.uid, { carga: e.target.value })} />
                </td>
                <td>
                  <input className="num-in" inputMode="numeric" placeholder={hints[i].reps} value={s.reps}
                    aria-label={`Repetições série ${i + 1}`}
                    onChange={(e) => setSet(s.uid, { reps: e.target.value })} />
                </td>
                <td>
                  <input className="num-in" inputMode="decimal" placeholder="–" value={s.rpe}
                    aria-label={`RPE série ${i + 1}`}
                    onChange={(e) => setSet(s.uid, { rpe: e.target.value })} />
                </td>
                <td>
                  <button className={`check ${s.feito ? 'on' : ''}`} aria-label="Marcar série como feita" onClick={() => toggle(s, i)}>
                    <ICheck />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button className="btn ghost add-set" onClick={() => onChange((e) => ({ ...e, sets: [...e.sets, newSet()] }))}>
        <IPlus /> Série
      </button>
    </div>
  );
}
