import { useMemo, useState } from 'react';
import { createExercicio, useStore } from '../store';
import { EQUIPAMENTOS, GRUPOS, type Exercicio } from '../types';
import { Sheet } from './Sheet';

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function ExercisePicker({ onPick, onClose }: { onPick: (e: Exercicio) => void; onClose: () => void }) {
  const exercicios = useStore((s) => s.catalog?.exercicios ?? []);
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const [grupo, setGrupo] = useState<string | null>(null);
  const [equip, setEquip] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const filtrados = useMemo(() => {
    const n = norm(q.trim());
    return exercicios.filter((e) => (!filtro || e.grupo === filtro) && (!n || norm(e.nome).includes(n) || norm(e.grupo ?? '').includes(n)));
  }, [q, exercicios, filtro]);

  async function criar() {
    setBusy(true);
    setErr(null);
    try {
      onPick(await createExercicio({ nome: q.trim(), grupo, equipamento: equip }));
    } catch (e: any) {
      setErr(e instanceof TypeError ? 'Sem conexão: para criar um exercício novo é preciso internet.' : e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={novo ? 'Novo exercício' : 'Adicionar exercício'} onClose={onClose}>
      <input className="input" placeholder={novo ? 'Nome do exercício' : 'Buscar…'} value={q}
        onChange={(e) => setQ(e.target.value)} autoFocus />
      {!novo ? (
        <>
          <div className="seg">
            {GRUPOS.filter((g) => exercicios.some((e) => e.grupo === g)).map((g) => (
              <button key={g} className={filtro === g ? 'on' : ''} onClick={() => setFiltro(filtro === g ? null : g)}>{g}</button>
            ))}
          </div>
          <div>
            {filtrados.map((e) => (
              <button key={e.id} className="pick" onClick={() => onPick(e)}>
                <div style={{ flex: 1 }}>
                  <div>{e.nome}</div>
                  <div className="sub">{[e.grupo, e.equipamento].filter(Boolean).join(' · ')}</div>
                </div>
              </button>
            ))}
            {!filtrados.length && <div className="empty small">Nenhum exercício encontrado.</div>}
          </div>
          <button className="btn block" onClick={() => setNovo(true)}>Criar “{q.trim() || 'novo exercício'}”</button>
        </>
      ) : (
        <>
          <label className="field">Grupo muscular
            <div className="seg">
              {GRUPOS.map((g) => <button key={g} className={grupo === g ? 'on' : ''} onClick={() => setGrupo(grupo === g ? null : g)}>{g}</button>)}
            </div>
          </label>
          <label className="field">Equipamento
            <div className="seg">
              {EQUIPAMENTOS.map((g) => <button key={g} className={equip === g ? 'on' : ''} onClick={() => setEquip(equip === g ? null : g)}>{g}</button>)}
            </div>
          </label>
          {err && <div className="banner warn">{err}</div>}
          <div className="row">
            <button className="btn" onClick={() => setNovo(false)}>Voltar</button>
            <button className="btn primary" style={{ flex: 1 }} disabled={!q.trim() || busy} onClick={criar}>
              {busy ? 'Salvando no Notion…' : 'Criar e adicionar'}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
