import { backendKind, setKey, sync, useStore } from '../store';
import { ISync } from './icons';

export function Settings({ onLogout }: { onLogout: () => void }) {
  const syncing = useStore((s) => s.syncing);
  const pending = useStore((s) => s.pending);
  const error = useStore((s) => s.error);
  const lastSync = useStore((s) => s.lastSync);
  const nSeries = useStore((s) => s.series.length);
  const catalog = useStore((s) => s.catalog);

  return (
    <div className="page">
      <h1>Ajustes</h1>

      <div className="card list">
        <h2>Sincronização com o Notion</h2>
        <div className="small muted">
          Última sincronização: {lastSync ? new Date(lastSync).toLocaleString('pt-BR') : 'nunca'}<br />
          {nSeries} séries no histórico · {catalog?.exercicios.length ?? 0} exercícios · {catalog?.fichas.length ?? 0} fichas<br />
          {pending.length ? `${pending.length} treino(s) aguardando envio` : 'Tudo enviado ✓'}
        </div>
        {error && <div className="banner warn">{error}</div>}
        <button className="btn primary" disabled={syncing} onClick={() => sync({ catalog: true })}>
          <ISync spin={syncing} /> Sincronizar agora
        </button>
        <button className="btn" disabled={syncing} onClick={() => sync({ catalog: true, full: true })}>
          Recarregar histórico completo
        </button>
        <div className="small muted">
          Use “recarregar” se você apagou ou editou séries direto no Notion.
        </div>
      </div>

      <div className="card list">
        <h2>Onde ficam os dados</h2>
        <div className="small muted">
          Tudo fica no Notion em <b>Saúde → Musculação 2026</b>: Fichas, Itens da Ficha, Exercícios, Séries
          e a linha do dia em <b>Registro de Exercícios</b> (divisão, sets, PRs, duração, academia e peso).
          Fichas podem ser criadas e editadas pelo app (lápis ao lado de cada ficha). Para esconder um exercício
          do catálogo, marque “Arquivado” no Notion.
        </div>
      </div>

      <div className="card list">
        <h2>Dicas</h2>
        <div className="small muted">
          • Toque no número da série para mudar o tipo: Normal → <b>A</b>quecimento → <b>D</b>rop set → <b>F</b>alha.
          Aquecimentos não contam como séries nem PRs.
          <br />• Campos em cinza mostram a sugestão (série anterior ou último treino); tocar no ✓ usa esses valores.
          <br />• PR = você nunca tinha feito essa carga com essas repetições (ou mais) antes.
          <br />• Quando você bate o topo da faixa de reps em todas as séries, o app sugere subir a carga (+2,5 kg; +2 kg em halteres).
          <br />• Funciona sem internet: o treino fica salvo no aparelho e é enviado quando a conexão voltar.
        </div>
      </div>

      {backendKind() === 'http' && (
        <button className="btn ghost danger" onClick={() => { setKey(''); onLogout(); }}>Sair (esquecer senha)</button>
      )}
    </div>
  );
}
