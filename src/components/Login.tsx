import { useState } from 'react';
import { sync, testKey } from '../store';

export function Login({ onDone }: { onDone: () => void }) {
  const [key, setKeyInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await testKey(key.trim());
      onDone();
      void sync({ catalog: true, full: true });
    } catch (e: any) {
      setErr(e instanceof TypeError ? 'Sem conexão com o servidor.' : e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page" style={{ justifyContent: 'center', minHeight: '100dvh', paddingBottom: 32 }}>
      <div style={{ fontSize: 44 }}>🏋️</div>
      <h1>Treino</h1>
      <p className="muted" style={{ margin: 0 }}>
        Digite a senha do app (a variável <code>APP_PASSWORD</code> configurada na Vercel).
      </p>
      <form onSubmit={submit} className="list">
        <input
          className="input" type="password" autoFocus placeholder="Senha"
          value={key} onChange={(e) => setKeyInput(e.target.value)}
        />
        {err && <div className="banner warn">{err}</div>}
        <button className="btn primary lg" disabled={!key || busy}>{busy ? 'Verificando…' : 'Entrar'}</button>
      </form>
    </div>
  );
}
