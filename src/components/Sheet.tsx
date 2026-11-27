import { useEffect, type ReactNode } from 'react';
import { IX } from './icons';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 style={{ flex: 1 }}>{title}</h2>
          <button className="icon-btn" aria-label="Fechar" onClick={onClose}><IX /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
