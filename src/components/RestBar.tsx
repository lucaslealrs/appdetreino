import { addRest, stopRest, useRest } from '../timer';
import { fmtDuration } from '../lib';

export function RestBar() {
  const r = useRest();
  if (!r) return null;
  return (
    <div className="rest" role="timer" aria-live="off">
      <div className="bar" style={{ width: `${(r.remaining / r.total) * 100}%` }} />
      <div>
        <div className="small" style={{ opacity: 0.7 }}>Descanso</div>
        <div className="t">{fmtDuration(r.remaining + 999)}</div>
      </div>
      <div className="spacer" />
      <button onClick={() => addRest(-15)}>−15</button>
      <button onClick={() => addRest(15)}>+15</button>
      <button onClick={stopRest}>Pular</button>
    </div>
  );
}
