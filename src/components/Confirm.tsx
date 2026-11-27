import { useSyncExternalStore } from 'react';

// Substitui window.confirm(), que o Claude bloqueia dentro de artifacts.
interface Pending { msg: string; ok: string; danger?: boolean; resolve: (v: boolean) => void }
let pending: Pending | null = null;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

export function ask(msg: string, opts: { ok?: string; danger?: boolean } = {}): Promise<boolean> {
  pending?.resolve(false);
  return new Promise((resolve) => {
    pending = { msg, ok: opts.ok ?? 'Confirmar', danger: opts.danger, resolve };
    emit();
  });
}

function close(v: boolean) {
  const p = pending;
  pending = null;
  emit();
  p?.resolve(v);
}

export function ConfirmHost() {
  const p = useSyncExternalStore((l) => (ls.add(l), () => ls.delete(l)), () => pending);
  if (!p) return null;
  return (
    <div className="backdrop" onClick={() => close(false)}>
      <div className="sheet" role="alertdialog" aria-label={p.msg} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-body" style={{ paddingTop: 20 }}>
          <h2 style={{ fontSize: 17 }}>{p.msg}</h2>
          <div className="row">
            <button className="btn" style={{ flex: 1 }} onClick={() => close(false)}>Cancelar</button>
            <button className={`btn ${p.danger ? 'danger' : 'primary'}`} style={{ flex: 1 }} autoFocus onClick={() => close(true)}>{p.ok}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
