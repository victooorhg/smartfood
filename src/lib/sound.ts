/** Aviso sonoro curto gerado no navegador (sem arquivos externos). Só toca após uma interação do usuário. */
let ctx: AudioContext | null = null;
export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { /* sem áudio */ }
}
export function beep(kind: 'new' | 'ready' = 'new') {
  try {
    unlockAudio();
    if (!ctx) return;
    const notes = kind === 'ready' ? [660, 880, 1046] : [880, 660];
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator(); const g = ctx!.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t = ctx!.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.17);
    });
    if ('vibrate' in navigator) navigator.vibrate?.(kind === 'ready' ? [200, 100, 200] : 120);
  } catch { /* ignora */ }
}
