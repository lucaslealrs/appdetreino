import { useEffect, useState } from 'react';
import { backendKind, getKey, useStore } from './store';
import { Home } from './components/Home';
import { Workout } from './components/Workout';
import { History } from './components/History';
import { Settings } from './components/Settings';
import { Login } from './components/Login';
import { RestBar } from './components/RestBar';
import { ConfirmHost } from './components/Confirm';
import { IChart, IDumbbell, IGear, IHome } from './components/icons';

const TABS = [
  { id: 'inicio', label: 'Início', Icon: IHome },
  { id: 'treino', label: 'Treino', Icon: IDumbbell },
  { id: 'historico', label: 'Histórico', Icon: IChart },
  { id: 'ajustes', label: 'Ajustes', Icon: IGear },
];

export function App() {
  const ready = useStore((s) => s.ready);
  const active = useStore((s) => !!s.active);
  const [logged, setLogged] = useState(!!getKey());
  const [tab, setTab] = useState(() => (location.hash.slice(1) || 'inicio'));

  useEffect(() => {
    history.replaceState(null, '', `#${tab}`);
    window.scrollTo(0, 0);
  }, [tab]);

  if (!ready) return null;
  if (import.meta.env.VITE_TARGET === 'artifact' && backendKind() === 'http') {
    return (
      <div className="app"><div className="page" style={{ justifyContent: 'center', minHeight: '100dvh' }}>
        <h1>Treino</h1>
        <p className="muted">
          Este app usa a sua conexão com o Notion no Claude. Libere o acesso ao Notion no aviso de permissões
          desta página (ou em claude.ai → Configurações → Conectores) e recarregue.
        </p>
      </div></div>
    );
  }
  if (!logged && backendKind() === 'http') return <div className="app"><Login onDone={() => setLogged(true)} /></div>;

  return (
    <div className="app">
      {tab === 'inicio' && <Home go={setTab} />}
      {tab === 'treino' && <Workout go={setTab} />}
      {tab === 'historico' && <History />}
      {tab === 'ajustes' && <Settings onLogout={() => setLogged(false)} />}
      <RestBar />
      <ConfirmHost />
      <nav className="tabbar">
        <div className="tabbar-inner">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} className={`tab ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>
              <Icon />
              {label}{id === 'treino' && active ? ' •' : ''}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
