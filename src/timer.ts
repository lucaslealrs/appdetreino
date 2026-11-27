import { useEffect, useState, useSyncExternalStore } from 'react';

// Cronômetro de descanso baseado em horário de término, então continua
// correto mesmo se o celular bloquear a tela ou o app for para segundo plano.

interface Timer { endAt: number; total: number }
let timer: Timer | null = load();
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;
let alarm: number | undefined;

function load(): Timer | null {
  try {
    const t = JSON.parse(localStorage.getItem('restTimer') ?? 'null');
    return t && t.endAt > Date.now() ? t : null;
  } catch {
    return null;
  }
}

function emit() {
  try {
    localStorage.setItem('restTimer', JSON.stringify(timer));
  } catch {
    /* ok */
  }
  listeners.forEach((l) => l());
  schedule();
}

function schedule() {
  clearTimeout(alarm);
  if (!timer) return;
  alarm = window.setTimeout(() => {
    timer = null;
    emit();
    ring();
  }, Math.max(0, timer.endAt - Date.now()));
}
schedule();

/** Precisa ser chamado a partir de um toque do usuário (desbloqueia o áudio no iOS). */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* sem áudio */
  }
}

function ring() {
  navigator.vibrate?.([250, 120, 250, 120, 400]);
  if (!ctx) return;
  const t0 = ctx.currentTime;
  [0, 0.25, 0.5].forEach((dt, i) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.frequency.value = i === 2 ? 1320 : 880;
    gain.gain.setValueAtTime(0.0001, t0 + dt);
    gain.gain.exponentialRampToValueAtTime(0.4, t0 + dt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.2);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(t0 + dt);
    osc.stop(t0 + dt + 0.22);
  });
}

export function startRest(seconds: number) {
  unlockAudio();
  timer = { endAt: Date.now() + seconds * 1000, total: seconds };
  emit();
}
export function addRest(seconds: number) {
  if (!timer) return;
  timer = { endAt: timer.endAt + seconds * 1000, total: Math.max(1, timer.total + seconds) };
  if (timer.endAt <= Date.now()) timer = null;
  emit();
}
export function stopRest() {
  timer = null;
  emit();
}

export function useRest() {
  const t = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => timer,
  );
  const [, tick] = useState(0);
  useEffect(() => {
    if (!t) return;
    const id = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(id);
  }, [t]);
  if (!t) return null;
  return { remaining: Math.max(0, t.endAt - Date.now()), total: t.total * 1000 };
}
